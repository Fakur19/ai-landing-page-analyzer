import { Ban, Clock, FileQuestion, FileWarning, Link2Off, RotateCw, ServerCrash, ShieldAlert, Sparkles, WifiOff } from "lucide-react";
import type { AnalysisFailure, FailureCode } from "../../shared/schema";

const META: Record<FailureCode, { title: string; icon: typeof Ban }> = {
  invalid_url: { title: "That URL can't be analyzed", icon: Link2Off },
  unreachable: { title: "We couldn't reach this page", icon: WifiOff },
  http_error: { title: "The page returned an error", icon: FileWarning },
  blocked: { title: "The site blocked our visit", icon: ShieldAlert },
  not_html: { title: "That's not a web page", icon: FileQuestion },
  insufficient_content: { title: "Not enough content to analyze", icon: FileQuestion },
  rate_limited: { title: "Slow down a little", icon: Clock },
  llm_error: { title: "The AI analysis failed", icon: Sparkles },
  internal_error: { title: "Something went wrong", icon: ServerCrash },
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
  const meta = META[error.code] ?? META.internal_error;
  const honest = error.code === "insufficient_content" || error.code === "blocked" || error.code === "not_html";
  const retryable = onRetry && (error.code === "llm_error" || error.code === "internal_error" || error.code === "unreachable");
  const Icon = meta.icon;

  return (
    <div className="animate-fade-in mx-auto max-w-xl rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-sm sm:p-10">
      <span className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full ${honest ? "bg-amber-50 text-amber-600" : "bg-rose-50 text-rose-600"}`}>
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </span>
      <h2 className="mt-4 text-lg font-semibold tracking-tight">{meta.title}</h2>
      <p className="mx-auto mt-2 max-w-md text-pretty text-sm leading-relaxed text-zinc-600">{error.message}</p>
      {error.details && <p className="mx-auto mt-3 max-w-md break-words font-mono text-xs text-zinc-400">{error.details}</p>}
      {honest && (
        <p className="mx-auto mt-4 max-w-md text-xs text-zinc-400">
          We only score pages we can actually read. We don't guess from a URL or a partial page.
        </p>
      )}
      <div className="mt-6 flex justify-center gap-2">
        {retryable && (
          <button
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700"
          >
            <RotateCw className="h-4 w-4" />
            Try again
          </button>
        )}
        <button
          onClick={onReset}
          className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50"
        >
          Try another URL
        </button>
      </div>
    </div>
  );
}
