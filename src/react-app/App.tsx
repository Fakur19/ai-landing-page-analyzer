import { useEffect, useState } from "react";
import type { AnalysisFailure, AnalysisResult, ProgressStep } from "../shared/schema";
import { analyze, loadAnalysis } from "./api";
import ErrorState from "./components/ErrorState";
import { REPO_URL } from "./components/examples";
import Landing from "./components/Landing";
import Progress, { type ProgressEntry } from "./components/Progress";
import Results from "./components/Results";
import UrlForm from "./components/UrlForm";

type State =
  | { kind: "idle" }
  | { kind: "loading"; url: string; entries: ProgressEntry[]; startedAt: number }
  | { kind: "loading-saved" }
  | { kind: "done"; result: AnalysisResult }
  | { kind: "error"; url: string; error: AnalysisFailure };

export default function App() {
  const [state, setState] = useState<State>({ kind: "idle" });

  const openSaved = (id: string) => {
    setState({ kind: "loading-saved" });
    history.replaceState(null, "", `/?id=${id}`);
    window.scrollTo({ top: 0 });
    loadAnalysis(id).then((o) => setState(o.ok ? { kind: "done", result: o.result } : { kind: "error", url: "", error: o.error }));
  };

  // Shareable links: /?id=<analysis id>
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("id");
    if (id) openSaved(id);
  }, []);

  const run = async (url: string, fresh = false) => {
    setState({ kind: "loading", url, entries: [], startedAt: Date.now() });
    history.replaceState(null, "", "/");
    window.scrollTo({ top: 0 });
    const outcome = await analyze(url, fresh, (step: ProgressStep, message: string) =>
      setState((s) => (s.kind === "loading" ? { ...s, entries: [...s.entries, { step, message }] } : s)),
    );
    if (outcome.ok) {
      setState({ kind: "done", result: outcome.result });
      history.replaceState(null, "", `/?id=${outcome.result.id}`);
    } else {
      setState({ kind: "error", url, error: outcome.error });
    }
  };

  const reset = () => {
    setState({ kind: "idle" });
    history.replaceState(null, "", "/");
    window.scrollTo({ top: 0 });
  };

  const busy = state.kind === "loading" || state.kind === "loading-saved";
  const currentUrl = state.kind === "done" ? state.result.url : state.kind === "loading" || state.kind === "error" ? state.url : "";
  const idle = state.kind === "idle";

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-ink/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <button onClick={reset} className="flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-signal">
            <Mark />
            <span className="font-display text-[15px] font-semibold tracking-tight text-white">Landing Page Analyzer</span>
          </button>
          {idle && (
            <nav className="hidden items-center gap-5 text-sm text-zinc-500 sm:flex">
              <a href="#method" className="transition hover:text-white">
                Method
              </a>
              <a href="#examples" className="transition hover:text-white">
                Examples
              </a>
            </nav>
          )}
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="ml-auto flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-white/25 hover:text-white"
          >
            <GithubMark className="h-3.5 w-3.5" />
            Source
          </a>
        </div>
      </header>

      <main className="w-full flex-1 pb-24">
        {idle ? (
          <Landing onSubmit={(u) => run(u)} onExample={openSaved} />
        ) : (
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="mx-auto max-w-3xl pt-8">
              <UrlForm key={currentUrl} initialUrl={currentUrl} busy={busy} onSubmit={(u) => run(u)} />
            </div>
            <div className="py-8">
              {state.kind === "loading" && <Progress url={state.url} entries={state.entries} startedAt={state.startedAt} />}
              {state.kind === "loading-saved" && <SavedSkeleton />}
              {state.kind === "error" && (
                <ErrorState error={state.error} onRetry={state.url ? () => run(state.url, true) : undefined} onReset={reset} />
              )}
              {state.kind === "done" && <Results result={state.result} onRefresh={() => run(state.result.url, true)} />}
            </div>
          </div>
        )}
      </main>

    </div>
  );
}

/** Viewfinder mark: four corner brackets around a dot, i.e. "pinned to a spot on the page". */
function Mark() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
      <rect width="24" height="24" rx="6" fill="#16161a" />
      <path d="M6 9.5V6h3.5M14.5 6H18v3.5M18 14.5V18h-3.5M9.5 18H6v-3.5" fill="none" stroke="#cdfa50" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="12" r="1.8" fill="#cdfa50" />
    </svg>
  );
}

function SavedSkeleton() {
  return (
    <div className="animate-pulse space-y-6">
      <div className="h-44 rounded-2xl bg-white/[0.04]" />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-96 rounded-2xl bg-white/[0.04]" />
        <div className="h-96 rounded-2xl bg-white/[0.04]" />
      </div>
    </div>
  );
}

function GithubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}
