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

export default function ErrorState({ error, onRetry }: { error: AnalysisFailure; onRetry?: () => void }) {
  const soft = error.code === "insufficient_content" || error.code === "blocked" || error.code === "not_html";
  return (
    <div className={`rounded-xl border p-6 ${soft ? "border-amber-200 bg-amber-50" : "border-rose-200 bg-rose-50"}`}>
      <h2 className={`text-lg font-semibold ${soft ? "text-amber-900" : "text-rose-900"}`}>{TITLES[error.code] ?? TITLES.internal_error}</h2>
      <p className={`mt-1 ${soft ? "text-amber-800" : "text-rose-800"}`}>{error.message}</p>
      {error.details && <p className="mt-2 text-sm text-slate-600">{error.details}</p>}
      {soft && (
        <p className="mt-3 text-sm text-slate-600">
          We only score pages we can actually read; we don't guess from a URL or a partial page.
        </p>
      )}
      {onRetry && (error.code === "llm_error" || error.code === "internal_error" || error.code === "unreachable") && (
        <button onClick={onRetry} className="mt-4 rounded-lg bg-white px-4 py-2 text-sm font-medium shadow-sm ring-1 ring-slate-300 hover:bg-slate-50">
          Try again
        </button>
      )}
    </div>
  );
}
