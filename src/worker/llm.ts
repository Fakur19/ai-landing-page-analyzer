import { AnalysisError } from "./errors";

/**
 * Every LLM call in the app goes through this module, and every call (success or failure) is
 * written to the single `llm_calls` table with its full input, raw output, token counts and latency.
 */

export type ChatMessage =
  | { role: "system" | "assistant"; content: string }
  | {
      role: "user";
      content: string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
    };

export interface CallMeta {
  analysisId: string;
  purpose: "visual" | "visual_fallback" | "analysis" | "analysis_retry";
  promptVersion: string;
}

export interface LlmResponse {
  text: string;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
}

interface LogRow {
  meta: CallMeta;
  provider: string;
  model: string;
  input: string;
  output: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
  error: string | null;
}

async function logCall(db: D1Database, r: LogRow): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO llm_calls (id, analysis_id, provider, model, purpose, prompt_version, input, output,
           input_tokens, output_tokens, total_tokens, latency_ms, status, error)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        r.meta.analysisId,
        r.provider,
        r.model,
        r.meta.purpose,
        r.meta.promptVersion,
        r.input,
        r.output,
        r.inputTokens,
        r.outputTokens,
        r.inputTokens !== null || r.outputTokens !== null ? (r.inputTokens ?? 0) + (r.outputTokens ?? 0) : null,
        r.latencyMs,
        r.error ? "error" : "ok",
        r.error,
      )
      .run();
  } catch (err) {
    // Logging must never break the analysis, but it should be visible in Workers logs.
    console.error("failed to write llm_calls row", err);
  }
}

async function sha256Hex(s: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(digest).slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Replace inline base64 images with a short placeholder so log rows stay readable and small. */
async function redactImages(messages: ChatMessage[]): Promise<ChatMessage[]> {
  return Promise.all(
    messages.map(async (m) => {
      if (m.role !== "user" || typeof m.content === "string") return m;
      const content = await Promise.all(
        m.content.map(async (part) => {
          if (part.type !== "image_url" || !part.image_url.url.startsWith("data:")) return part;
          const url = part.image_url.url;
          const kb = Math.round((url.length * 3) / 4 / 1024);
          return { type: "image_url" as const, image_url: { url: `[inline image ${url.slice(5, url.indexOf(";"))}, ~${kb} KB, sha256:${await sha256Hex(url)}]` } };
        }),
      );
      return { ...m, content };
    }),
  );
}

/** DeepSeek (or any OpenAI-compatible endpoint) chat completion in JSON mode. */
export async function chatJson(
  env: Env,
  meta: CallMeta,
  messages: ChatMessage[],
  opts: ChatOpts & { jsonSchema?: object } = {},
): Promise<LlmResponse> {
  if (opts.jsonSchema) {
    try {
      return await chatJsonOnce(env, meta, messages, opts, { type: "json_schema", json_schema: opts.jsonSchema });
    } catch (err) {
      // Some OpenAI-compatible gateways reject json_schema; fall back to plain JSON mode.
      if (!(err instanceof AnalysisError && /HTTP 4\d\d.*(response_format|json_schema|schema)/i.test(err.details ?? ""))) throw err;
    }
  }
  return chatJsonOnce(env, meta, messages, opts, { type: "json_object" });
}

interface ChatOpts {
  maxTokens?: number;
  temperature?: number;
  /** Defaults to LLM_MODEL. */
  model?: string;
  timeoutMs?: number;
}

async function chatJsonOnce(
  env: Env,
  meta: CallMeta,
  messages: ChatMessage[],
  opts: ChatOpts,
  responseFormat: object,
): Promise<LlmResponse> {
  const baseUrl = (env.LLM_BASE_URL || "https://api.deepseek.com").replace(/\/+$/, "");
  const model = opts.model || env.LLM_MODEL || "deepseek-v4.1-flash";
  const provider = safeHost(baseUrl);
  const body = {
    model,
    messages,
    temperature: opts.temperature ?? 0.2,
    max_tokens: opts.maxTokens ?? 4000,
    response_format: responseFormat,
  };

  const started = Date.now();
  let text: string | null = null;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let error: string | null = null;
  try {
    if (!env.LLM_API_KEY) throw new Error("LLM_API_KEY is not configured");
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.LLM_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 150_000),
    });
    const raw = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${raw.slice(0, 500)}`);
    const json = JSON.parse(raw) as {
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    text = json.choices?.[0]?.message?.content ?? "";
    inputTokens = json.usage?.prompt_tokens ?? null;
    outputTokens = json.usage?.completion_tokens ?? null;
    if (!text.trim()) throw new Error(`empty completion (finish_reason=${json.choices?.[0]?.finish_reason ?? "?"})`);
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  const latencyMs = Date.now() - started;

  await logCall(env.DB, {
    meta,
    provider,
    model,
    input: JSON.stringify({ ...body, messages: await redactImages(messages) }),
    output: text,
    inputTokens,
    outputTokens,
    latencyMs,
    error,
  });

  if (error || text === null) {
    throw new AnalysisError("llm_error", "The AI model didn't return a usable answer. Please try again in a moment.", error ?? undefined);
  }
  return { text, model, inputTokens, outputTokens, latencyMs };
}

const VISION_TIMEOUT_MS = 30_000;

/**
 * Visual pass on the screenshot. Primary: the same DeepSeek model as the analysis (it accepts images
 * through the OpenAI-compatible gateway). Fallback: a Workers AI vision model, so one provider hiccup
 * doesn't cost the visual notes. Both attempts are logged; the step stays optional for the caller.
 */
export async function visionJson(env: Env, meta: CallMeta, messages: ChatMessage[]): Promise<LlmResponse> {
  try {
    return await chatJsonOnce(
      env,
      meta,
      messages,
      { model: env.VISION_MODEL || env.LLM_MODEL, temperature: 0, maxTokens: 1500, timeoutMs: VISION_TIMEOUT_MS },
      { type: "json_object" },
    );
  } catch (err) {
    console.warn("primary vision model failed, trying Workers AI fallback", err);
    return workersAiVision(env, { ...meta, purpose: "visual_fallback" }, messages);
  }
}

async function workersAiVision(env: Env, meta: CallMeta, messages: ChatMessage[]): Promise<LlmResponse> {
  const model = env.VISION_FALLBACK_MODEL;
  const started = Date.now();
  let text: string | null = null;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let error: string | null = null;
  try {
    const run = env.AI.run(model as Parameters<Ai["run"]>[0], {
      messages,
      max_tokens: 1500,
      temperature: 0,
    } as never) as Promise<{ response?: unknown; usage?: { prompt_tokens?: number; completion_tokens?: number } }>;
    // Workers AI vision can be very slow; don't let it hold up the whole analysis.
    const out = await Promise.race([
      run,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`timed out after ${VISION_TIMEOUT_MS / 1000}s`)), VISION_TIMEOUT_MS)),
    ]);
    text = typeof out.response === "string" ? out.response : JSON.stringify(out.response ?? "");
    inputTokens = out.usage?.prompt_tokens ?? null;
    outputTokens = out.usage?.completion_tokens ?? null;
    if (!text.trim()) throw new Error("empty response");
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  const latencyMs = Date.now() - started;

  await logCall(env.DB, {
    meta,
    provider: "workers-ai",
    model,
    input: JSON.stringify({ model, messages: await redactImages(messages) }),
    output: text,
    inputTokens,
    outputTokens,
    latencyMs,
    error,
  });

  if (error || text === null) throw new Error(error ?? "vision call failed");
  return { text, model, inputTokens, outputTokens, latencyMs };
}

function safeHost(u: string): string {
  try {
    const h = new URL(u).host;
    return h.includes("deepseek") ? `deepseek (${h})` : h;
  } catch {
    return "unknown";
  }
}

/** Parse a JSON object out of model text (tolerates ```json fences or leading prose). */
export function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error("no JSON object found in model output");
  }
}
