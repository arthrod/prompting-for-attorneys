import { beforeEach, expect, test } from "bun:test";
import { createWorker, type Env } from "../src/index.ts";
import { LIMITS } from "../src/ratelimit.ts";

type Chat = Env["MODEL"]["chat"];
function fakeEnv(chat: Chat, allowed = true) {
  const calls: Array<Parameters<Chat>[0]> = [];
  const env: Env = {
    MODEL: { chat: (input) => (calls.push(input), chat(input)) },
    TRY_IT: { limit: () => Promise.resolve({ success: allowed }) },
  };
  return { env, calls };
}
const answers = (text: string): Chat => () => Promise.resolve({ ok: true, text, inputTokens: 1, outputTokens: 1 });
const fails = (status: number, budget = false): Chat => () => Promise.resolve({ ok: false, status, budget });
let caller = 0;
let worker = createWorker();
beforeEach(() => {
  worker = createWorker();
});
const post = (body: string, env: Env, headers: Record<string, string> = {}) =>
  worker.fetch(
    new Request("https://x.test/api/complete", {
      method: "POST", body, headers: { "cf-connecting-ip": `test-${caller++}`, ...headers },
    }),
    env,
  );

test("the chosen model is the one called", async () => {
  const { env, calls } = fakeEnv(answers("Hello."));
  const res = await post(JSON.stringify({ prompt: "Hi", model: "gpt-oss-20b" }), env);
  expect(await res.json()).toEqual({ text: "Hello." });
  expect(calls[0]!.model).toBe("openai/gpt-oss-20b");
});

test("bad input never reaches the model", async () => {
  const { env, calls } = fakeEnv(answers("x"));
  expect((await post("{", env)).status).toBe(400);
  expect((await post("null", env)).status).toBe(400);
  expect((await post(JSON.stringify({ prompt: " " }), env)).status).toBe(400);
  expect((await post(JSON.stringify({ prompt: "Hi", model: "other" }), env)).status).toBe(400);
  expect(calls).toHaveLength(0);
});

test("a prompt of any length reaches the model whole", async () => {
  const { env, calls } = fakeEnv(answers("ok"));
  const prompt = `  START ${"Review this clause carefully. ".repeat(50_000)}END\n`;
  expect((await post(JSON.stringify({ prompt }), env)).status).toBe(200);
  expect(calls[0]!.messages[1]!.content === prompt).toBe(true);
});

test("a forged X-Forwarded-For does not reset the caller's limit", async () => {
  const { env } = fakeEnv(answers("ok"));
  const statuses: number[] = [];
  for (let i = 0; i <= LIMITS.perIp; i++) {
    const res = await post(JSON.stringify({ prompt: "Hi" }), env, {
      "cf-connecting-ip": "one", "x-forwarded-for": `10.0.0.${i}`,
    });
    statuses.push(res.status);
  }
  expect(statuses.slice(0, -1).every((s) => s === 200)).toBe(true);
  expect(statuses.at(-1)).toBe(429);
});

test("the location cap, a model failure and a spent budget are reported", async () => {
  const ask = async (env: Env) => post(JSON.stringify({ prompt: "Hi" }), env);
  expect((await ask(fakeEnv(answers("x"), false).env)).status).toBe(429);
  expect((await ask(fakeEnv(() => Promise.reject(new Error("down"))).env)).status).toBe(502);
  expect((await ask(fakeEnv(fails(502)).env)).status).toBe(502);
  const spent = await ask(fakeEnv(fails(429, true)).env);
  expect(spent.status).toBe(429);
  expect(await spent.text()).toContain("AI budget for the month");
});

test("other paths and methods are refused", async () => {
  const { env } = fakeEnv(answers("x"));
  expect((await worker.fetch(new Request("https://x.test/api/nope"), env)).status).toBe(404);
  expect((await worker.fetch(new Request("https://x.test/api/complete"), env)).status).toBe(405);
});
