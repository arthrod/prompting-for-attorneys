import { beforeEach, expect, test } from "bun:test";
import { createWorker, type Env } from "../src/index.ts";
import { LIMITS } from "../src/ratelimit.ts";

function fakeEnv(run: Env["AI"]["run"], allowed = true) {
  const calls: Array<{ model: string; input: Record<string, unknown> }> = [];
  const env: Env = {
    AI: { run: (model, input) => (calls.push({ model, input }), run(model, input)) },
    TRY_IT: { limit: () => Promise.resolve({ success: allowed }) },
  };
  return { env, calls };
}
const answers = (content: string) => () => Promise.resolve({ choices: [{ message: { content } }] });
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
  const { env, calls } = fakeEnv(answers(" Hello. "));
  const res = await post(JSON.stringify({ prompt: "Hi", model: "gpt-oss-20b" }), env);
  expect(await res.json()).toEqual({ text: "Hello." });
  expect(calls[0]!.model).toBe("@cf/openai/gpt-oss-20b");
});

test("bad input never reaches the model", async () => {
  const { env, calls } = fakeEnv(answers("x"));
  expect((await post("{", env)).status).toBe(400);
  expect((await post("null", env)).status).toBe(400);
  expect((await post(JSON.stringify({ prompt: " " }), env)).status).toBe(400);
  expect((await post(JSON.stringify({ prompt: "Hi", model: "other" }), env)).status).toBe(400);
  expect((await post(JSON.stringify({ prompt: "x".repeat(4001) }), env)).status).toBe(413);
  expect((await post("x".repeat(17_000), env)).status).toBe(413);
  expect(calls).toHaveLength(0);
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

test("the location cap, a model failure and an empty answer are reported", async () => {
  expect((await post(JSON.stringify({ prompt: "Hi" }), fakeEnv(answers("x"), false).env)).status).toBe(429);
  expect((await post(JSON.stringify({ prompt: "Hi" }), fakeEnv(() => Promise.reject(new Error("down"))).env)).status).toBe(502);
  expect((await post(JSON.stringify({ prompt: "Hi" }), fakeEnv(answers("")).env)).status).toBe(502);
});

test("other paths and methods are refused", async () => {
  const { env } = fakeEnv(answers("x"));
  expect((await worker.fetch(new Request("https://x.test/api/nope"), env)).status).toBe(404);
  expect((await worker.fetch(new Request("https://x.test/api/complete"), env)).status).toBe(405);
});
