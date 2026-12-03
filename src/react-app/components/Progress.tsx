import { Check, CircleDashed, Loader2, Minus } from "lucide-react";
import { useEffect, useState } from "react";
import type { ProgressStep } from "../../shared/schema";

export interface ProgressEntry {
  step: ProgressStep;
  message: string;
}

const BASE: { step: ProgressStep; label: string }[] = [
  { step: "rendering", label: "Open the page in a headless browser" },
  { step: "extracting", label: "Read the page structure" },
  { step: "visual", label: "Look at the first screen" },
  { step: "analyzing", label: "Analyze offer, CTA, trust and copy (3 passes)" },
];

type Status = "done" | "active" | "pending" | "skipped";

export default function Progress({ url, entries, startedAt }: { url: string; entries: ProgressEntry[]; startedAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const seen = new Set(entries.map((e) => e.step));
  const fellBack = seen.has("fetching");
  const steps = [...BASE];
  if (fellBack) steps.splice(1, 0, { step: "fetching", label: "Browser unavailable: fetch the raw HTML instead" });
  if (seen.has("verifying")) steps.push({ step: "verifying", label: "Ask the model to correct unverifiable findings" });

  const current = entries.length ? entries[entries.length - 1].step : "rendering";
  const currentIdx = steps.findIndex((s) => s.step === current);
  const status = (i: number): Status => {
    const s = steps[i].step;
    if (fellBack && s === "visual") return "skipped";
    if (i < currentIdx) return "done";
    if (i === currentIdx) return "active";
    return "pending";
  };
  const elapsed = Math.max(0, Math.round((now - startedAt) / 1000));
  const host = safeHost(url);

  return (
    <div className="animate-fade-in mx-auto max-w-xl rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="flex items-baseline justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-widest text-zinc-400">Analyzing</p>
          <p className="mt-1 truncate font-medium text-zinc-900">{host}</p>
        </div>
        <span className="shrink-0 tabular-nums text-sm text-zinc-400">{elapsed}s</span>
      </div>

      <ol className="mt-6 space-y-0">
        {steps.map((s, i) => {
          const st = status(i);
          return (
            <li key={s.step} className="relative flex gap-3 pb-5 last:pb-0">
              {i < steps.length - 1 && <span className="absolute left-[11px] top-6 h-[calc(100%-1.25rem)] w-px bg-zinc-200" />}
              <StepIcon status={st} />
              <span
                className={`pt-0.5 text-sm ${st === "active" ? "font-medium text-zinc-900" : st === "done" ? "text-zinc-600" : "text-zinc-400"} ${st === "skipped" ? "line-through" : ""}`}
              >
                {s.label}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-6 h-1 overflow-hidden rounded-full bg-zinc-100">
        <div
          className="h-full rounded-full bg-zinc-900 transition-all duration-700"
          style={{ width: `${Math.min(95, ((currentIdx + 0.5) / steps.length) * 100)}%` }}
        />
      </div>
      <p className="mt-3 text-xs text-zinc-400">Usually takes 25–50 seconds. Progress is streamed live from the server.</p>
    </div>
  );
}

function StepIcon({ status }: { status: Status }) {
  const base = "relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full";
  if (status === "done")
    return (
      <span className={`${base} bg-zinc-900 text-white`}>
        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
      </span>
    );
  if (status === "active")
    return (
      <span className={`${base} bg-white ring-1 ring-zinc-300`}>
        <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-900" />
      </span>
    );
  if (status === "skipped")
    return (
      <span className={`${base} bg-zinc-100 text-zinc-400`}>
        <Minus className="h-3.5 w-3.5" />
      </span>
    );
  return (
    <span className={`${base} bg-white text-zinc-300`}>
      <CircleDashed className="h-5 w-5" />
    </span>
  );
}

function safeHost(url: string): string {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).host;
  } catch {
    return url;
  }
}
