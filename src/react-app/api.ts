import type { AnalysisFailure, AnalysisResult, ProgressStep, StreamEvent } from "../shared/schema";

export type Outcome = { ok: true; result: AnalysisResult } | { ok: false; error: AnalysisFailure };

/** Calls the streaming analyze endpoint, reporting progress events as they arrive. */
export async function analyze(url: string, fresh: boolean, onProgress: (step: ProgressStep, message: string) => void): Promise<Outcome> {
  let res: Response;
  try {
    res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, fresh }),
    });
  } catch {
    return { ok: false, error: { status: "failed", code: "internal_error", message: "Couldn't reach the analyzer. Check your connection." } };
  }
  if (!res.body) {
    return { ok: false, error: { status: "failed", code: "internal_error", message: `Unexpected response (HTTP ${res.status}).` } };
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (value) buffer += value;
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      const event = JSON.parse(line) as StreamEvent;
      if (event.type === "progress") onProgress(event.step, event.message);
      else if (event.type === "result") return { ok: true, result: event.result };
      else return { ok: false, error: event.error };
    }
    if (done) break;
  }
  return { ok: false, error: { status: "failed", code: "internal_error", message: "The analysis stopped unexpectedly. Please try again." } };
}

export async function loadAnalysis(id: string): Promise<Outcome> {
  const res = await fetch(`/api/analyses/${encodeURIComponent(id)}`);
  const json = await res.json();
  return res.ok ? { ok: true, result: json as AnalysisResult } : { ok: false, error: json as AnalysisFailure };
}
