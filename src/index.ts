// The course pages are static files built by scripts/build.ts. This Worker only
// answers the try-it box. Prompts are not stored.
import { createLimiter, type Limiter, LIMITS } from "./ratelimit.ts";
import { MODELS, resolveModel } from "./models.ts";

export interface Env {
  AI: { run(model: string, input: Record<string, unknown>): Promise<unknown> };
  TRY_IT: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

const SYSTEM =
  "You are assisting a lawyer who is practising prompting techniques. Answer the prompt directly and professionally. Do not add disclaimers about seeking legal counsel.";
const MAX_BODY_BYTES = 16 * 1024;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

/** The answer text from a Workers AI chat completion. */
export function completionText(out: unknown): string {
  const choice = (out as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0];
  const content = choice?.message?.content ?? (out as { response?: unknown })?.response;
  return typeof content === "string" ? content.trim() : "";
}

export async function complete(request: Request, env: Env, limiter: Limiter): Promise<Response> {
  const raw = await request.arrayBuffer();
  if (raw.byteLength > MAX_BODY_BYTES) return json({ error: "request too large" }, 413);
  let body: { prompt?: unknown; model?: unknown } | null;
  try {
    body = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return json({ error: "invalid JSON body" }, 400);
  }
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) return json({ error: "empty prompt" }, 400);
  if (prompt.length > LIMITS.maxPromptChars) return json({ error: "prompt too long" }, 413);
  const model = resolveModel(body?.model);
  if (!model) return json({ error: `unknown model; use one of ${MODELS.map((m) => m.id).join(", ")}` }, 400);

  // Set by Cloudflare. X-Forwarded-For can be forged by the caller, so it is not read.
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const verdict = limiter.take(ip);
  if (!verdict.ok || !(await env.TRY_IT.limit({ key: "all" })).success) {
    return json(
      { error: "Too many requests to the model; try again in a minute." },
      429,
      { "Retry-After": String(verdict.retryAfterS ?? 60) },
    );
  }

  // Length only. The prompt itself is not logged or stored.
  console.log("[complete]", model.id, "chars=", prompt.length);
  let text = "";
  try {
    text = completionText(
      await env.AI.run(model.workersAi, {
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: prompt },
        ],
        max_completion_tokens: 2000,
        ...model.params,
      }),
    );
  } catch (err) {
    console.error("[complete] model error", err instanceof Error ? err.message : "unknown");
    return json({ error: "The model could not be reached." }, 502);
  }
  if (!text) return json({ error: "The model returned no text." }, 502);
  return json({ text });
}

/** The Worker, with its own in-memory counters. */
export function createWorker(limiter: Limiter = createLimiter()) {
  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      if (new URL(request.url).pathname !== "/api/complete") return json({ error: "not found" }, 404);
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405, { Allow: "POST" });
      return complete(request, env, limiter);
    },
  };
}

export default createWorker();
