import { Hono } from "hono";
import { stream } from "hono/streaming";
import type { AnalysisFailure, StreamEvent } from "../shared/schema";
import { analyzeUrl } from "./analyze";
import { countRecentByIp, findCached, getAnalysis, saveFailure, saveSuccess } from "./db";
import { AnalysisError } from "./errors";
import { normalizeAndValidateUrl } from "./urlGuard";

const app = new Hono<{ Bindings: Env }>();

app.get("/api/health", (c) => c.json({ ok: true }));

/**
 * POST /api/analyze  { url: string, fresh?: boolean }
 * Streams newline-delimited JSON (StreamEvent): progress events, then one result or error.
 */
app.post("/api/analyze", async (c) => {
  const body = await c.req.json<{ url?: string; fresh?: boolean }>().catch(() => ({}) as { url?: string; fresh?: boolean });
  const ip = c.req.header("cf-connecting-ip") ?? "local";
  const analysisId = crypto.randomUUID();

  c.header("Content-Type", "application/x-ndjson; charset=utf-8");
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");

  return stream(c, async (s) => {
    const send = (e: StreamEvent) => s.write(`${JSON.stringify(e)}\n`);
    let url: URL | null = null;
    try {
      url = normalizeAndValidateUrl(body.url ?? "");

      if (!body.fresh) {
        const cached = await findCached(c.env.DB, url.toString());
        if (cached) {
          await send({ type: "result", result: cached });
          return;
        }
      }

      const limit = Number(c.env.RATE_LIMIT_PER_HOUR) || 20;
      if ((await countRecentByIp(c.env.DB, ip)) >= limit) {
        throw new AnalysisError("rate_limited", `You've reached the limit of ${limit} analyses per hour. Please try again later.`);
      }

      const { result, screenshotBase64 } = await analyzeUrl(c.env, analysisId, url, (step, message) => {
        void send({ type: "progress", step, message });
      });
      await saveSuccess(c.env.DB, ip, result, screenshotBase64);
      if (result.screenshot && screenshotBase64) result.screenshot.data_url = `data:image/jpeg;base64,${screenshotBase64}`;
      await send({ type: "result", result });
    } catch (err) {
      const failure: AnalysisFailure =
        err instanceof AnalysisError
          ? {
              status: "failed",
              code: err.code,
              message: err.message,
              // provider error bodies stay in the logs, not in the UI
              details: err.code === "llm_error" ? undefined : err.details?.slice(0, 300),
              id: analysisId,
            }
          : { status: "failed", code: "internal_error", message: "Something went wrong while analyzing this page.", id: analysisId };
      if (!(err instanceof AnalysisError)) console.error("analysis failed", err);
      if (url && failure.code !== "rate_limited" && failure.code !== "invalid_url") {
        await saveFailure(c.env.DB, analysisId, url.toString(), ip, failure).catch((e) => console.error(e));
      }
      await send({ type: "error", error: failure });
    }
  });
});

app.get("/api/analyses/:id", async (c) => {
  const result = await getAnalysis(c.env.DB, c.req.param("id"));
  if (!result) return c.json({ status: "failed", code: "internal_error", message: "Analysis not found." } satisfies AnalysisFailure, 404);
  return c.json(result);
});

app.notFound((c) => c.json({ error: "Not found" }, 404));

export default app;
