// The course pages are static files built by scripts/build.ts. This Worker only
// answers the try-it box. Prompts are not stored.
import { createLimiter, type Limiter } from "./ratelimit.ts";
import { MODELS, resolveModel } from "./models.ts";

export type ChatResult =
  | { ok: true; text: string; inputTokens: number; outputTokens: number }
  | { ok: false; status: number; budget: boolean };

export interface Env {
  /** The playbook demo's ModelGateway. It holds the key and the monthly budget. */
  MODEL: { chat(input: { model: string; messages: { role: "system" | "user"; content: string }[] }): Promise<ChatResult> };
  TRY_IT: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

const SYSTEM =
  "You are assisting a lawyer who is practising prompting techniques. Answer the prompt directly and professionally. Do not add disclaimers about seeking legal counsel.";

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export async function complete(request: Request, env: Env, limiter: Limiter): Promise<Response> {
  let body: { prompt?: unknown; model?: unknown } | null;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid JSON body" }, 400);
  }
  const prompt = typeof body?.prompt === "string" ? body.prompt : "";
  if (!prompt.trim()) return json({ error: "empty prompt" }, 400);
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

  let result: ChatResult;
  try {
    result = await env.MODEL.chat({
      model: model.openRouter,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: prompt },
      ],
    });
  } catch (err) {
    console.error("[complete] model error", err instanceof Error ? err.name : "unknown");
    return json({ error: "The model could not be reached." }, 502);
  }
  if (!result.ok) {
    if (result.budget) return json({ error: "The course has used its AI budget for the month. It resets on the 1st." }, 429);
    return result.status === 429
      ? json({ error: "The model is busy; try again in a minute." }, 429, { "Retry-After": "60" })
      : json({ error: "The model could not be reached." }, 502);
  }
  // Token counts only. The prompt itself is not logged or stored.
  console.log("[complete]", model.id, "tokens in=", result.inputTokens, "out=", result.outputTokens);
  return json({ text: result.text });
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
