import { Check, Loader2, Minus } from "lucide-react";
import { useEffect, useState } from "react";
import type { ProgressStep } from "../../shared/schema";

export interface ProgressEntry {
  step: ProgressStep;
  message: string;
}

const BASE: { step: ProgressStep; label: string }[] = [
  { step: "rendering", label: "Render the page in a headless browser" },
  { step: "extracting", label: "Read the structure into elements E1…En" },
  { step: "visual", label: "Look at the first screen" },
  { step: "analyzing", label: "Judge offer, CTA, trust and copy (3 passes)" },
];

type Status = "done" | "active" | "pending" | "skipped";

export default function Progress({ url, entries, startedAt }: { url: string; entries: ProgressEntry[]; startedAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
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
    if (fellBack && steps[i].step === "visual") return "skipped";
    if (i < currentIdx) return "done";
    if (i === currentIdx) return "active";
    return "pending";
  };
  const elapsed = Math.max(0, (now - startedAt) / 1000);
  const host = safeHost(url);

  return (
    <div className="animate-fade-in mx-auto max-w-xl overflow-hidden rounded-xl border border-white/10 bg-panel">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-3 font-mono text-[11px]">
        <span className="h-1.5 w-1.5 animate-blink rounded-full bg-signal" />
        <span className="truncate text-zinc-300">{host}</span>
        <span className="ml-auto tabular-nums text-zinc-500">{elapsed.toFixed(1)}s</span>
      </div>

      <ol className="px-5 py-5">
        {steps.map((s, i) => {
          const st = status(i);
          return (
            <li key={s.step} className="relative flex gap-3 pb-5 last:pb-0">
              {i < steps.length - 1 && <span className="absolute left-[9px] top-6 h-[calc(100%-1.5rem)] w-px bg-white/10" />}
              <StepIcon status={st} />
              <span
                className={`text-sm ${st === "active" ? "text-white" : st === "done" ? "text-zinc-400" : "text-zinc-600"} ${st === "skipped" ? "line-through" : ""}`}
              >
                {s.label}
                {st === "active" && <span className="animate-blink ml-0.5 text-signal">▍</span>}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="border-t border-white/10 px-5 py-3">
        <div className="h-0.5 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-signal transition-all duration-700"
            style={{ width: `${Math.min(95, ((currentIdx + 0.5) / steps.length) * 100)}%` }}
          />
        </div>
        <p className="mt-2.5 font-mono text-[11px] text-zinc-600">usually 25–50 s · progress streamed live from the worker</p>
      </div>
    </div>
  );
}

function StepIcon({ status }: { status: Status }) {
  const base = "relative z-10 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full";
  if (status === "done")
    return (
      <span className={`${base} bg-signal text-black`}>
        <Check className="h-3 w-3" strokeWidth={3} />
      </span>
    );
  if (status === "active")
    return (
      <span className={`${base} bg-panel ring-1 ring-signal/60`}>
        <Loader2 className="h-3 w-3 animate-spin text-signal" />
      </span>
    );
  if (status === "skipped")
    return (
      <span className={`${base} bg-white/5 text-zinc-600`}>
        <Minus className="h-3 w-3" />
      </span>
    );
  return <span className={`${base} bg-panel ring-1 ring-white/15`} />;
}

function safeHost(url: string): string {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).host;
  } catch {
    return url;
  }
}
