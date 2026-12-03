import { RotateCw } from "lucide-react";
import type { AnalysisFailure, FailureCode } from "../../shared/schema";

const TITLES: Record<FailureCode, string> = {
  invalid_url: "That URL can't be analyzed",
  unreachable: "We couldn't reach this page",
  http_error: "The page returned an error",
  blocked: "The site blocked our visit",
  not_html: "That's not a web page",
  insufficient_content: "Not enough content to analyze",
  rate_limited: "Slow down a little",
  llm_error: "The AI analysis failed",
  internal_error: "Something went wrong",
};

export default function ErrorState({
  error,
  onRetry,
  onReset,
}: {
  error: AnalysisFailure;
  onRetry?: () => void;
  onReset: () => void;
}) {
  const honest = error.code === "insufficient_content" || error.code === "blocked" || error.code === "not_html";
  const retryable = onRetry && (error.code === "llm_error" || error.code === "internal_error" || error.code === "unreachable");

  return (
    <div className="animate-fade-in mx-auto max-w-xl overflow-hidden rounded-xl border border-white/10 bg-panel">
      <div className="flex items-center gap-2 border-b border-white/10 px-5 py-3 font-mono text-[11px]">
        <span className={`h-1.5 w-1.5 rounded-full ${honest ? "bg-amber-400" : "bg-rose-500"}`} />
        <span className={honest ? "text-amber-300" : "text-rose-400"}>{honest ? "REFUSED" : "FAILED"}</span>
        <span className="text-zinc-600">· {error.code}</span>
      </div>
      <div className="p-6 sm:p-8">
        <h2 className="font-display text-xl font-semibold tracking-tight text-white">{TITLES[error.code] ?? TITLES.internal_error}</h2>
        <p className="mt-2 text-pretty text-sm leading-relaxed text-zinc-400">{error.message}</p>
        {error.details && <p className="mt-3 break-words font-mono text-xs text-zinc-600">{error.details}</p>}
        {honest && (
          <p className="mt-4 border-l-2 border-signal/40 pl-3 text-sm text-zinc-400">
            We only score pages we can actually read. We don't guess from a URL or a partial page.
          </p>
        )}
        <div className="mt-6 flex gap-2">
          {retryable && (
            <button
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-signal"
            >
              <RotateCw className="h-4 w-4" />
              Try again
            </button>
          )}
          <button
            onClick={onReset}
            className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-zinc-300 transition hover:border-white/25 hover:text-white"
          >
            Try another URL
          </button>
        </div>
      </div>
    </div>
  );
}
