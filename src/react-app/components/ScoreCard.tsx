import type { AnalysisResult } from "../../shared/schema";

/** One colour scale for the whole app: overall score (0–100) and criterion scores (0–10). */
export function tone(score100: number) {
  if (score100 >= 85) return { text: "text-emerald-400", bar: "bg-emerald-400", soft: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/25", stroke: "#34d399" };
  if (score100 >= 70) return { text: "text-lime-400", bar: "bg-lime-400", soft: "bg-lime-400/10 text-lime-300 ring-lime-400/25", stroke: "#a3e635" };
  if (score100 >= 50) return { text: "text-amber-400", bar: "bg-amber-400", soft: "bg-amber-400/10 text-amber-300 ring-amber-400/25", stroke: "#fbbf24" };
  return { text: "text-rose-400", bar: "bg-rose-500", soft: "bg-rose-500/10 text-rose-300 ring-rose-500/25", stroke: "#f43f5e" };
}

/** Score dial drawn as 50 tick marks (an instrument gauge, not a generic ring). */
export function ScoreDial({ score, size = 148 }: { score: number; size?: number }) {
  const t = tone(score);
  const ticks = 50;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="h-full w-full">
        {Array.from({ length: ticks }, (_, i) => {
          const a = (i / ticks) * Math.PI * 2 - Math.PI / 2;
          const on = i < Math.round((score / 100) * ticks);
          const r1 = 46;
          const r2 = on ? 57 : 54;
          return (
            <line
              key={i}
              x1={60 + r1 * Math.cos(a)}
              y1={60 + r1 * Math.sin(a)}
              x2={60 + r2 * Math.cos(a)}
              y2={60 + r2 * Math.sin(a)}
              stroke={on ? t.stroke : "rgba(255,255,255,0.1)"}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-[44px] font-semibold leading-none tabular-nums tracking-[-0.04em] text-white">{score}</span>
        <span className="mt-1 font-mono text-[10px] text-zinc-500">/ 100</span>
      </div>
    </div>
  );
}

export function BandPill({ result }: { result: AnalysisResult }) {
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider ring-1 ring-inset ${tone(result.score).soft}`}>
      {result.band}
    </span>
  );
}

/** Segmented bars next to the score, so the number explains itself at a glance. */
export function MiniBreakdown({ result }: { result: AnalysisResult }) {
  return (
    <ul className="space-y-3">
      {result.criteria.map((c) => (
        <li key={c.key} title={c.question}>
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <span className="truncate text-zinc-400">{c.label}</span>
            <span className="shrink-0 font-mono tabular-nums text-zinc-200">
              {c.score}
              <span className="text-zinc-600">/10</span>
            </span>
          </div>
          <Segments score={c.score} className="mt-1.5" />
        </li>
      ))}
    </ul>
  );
}

function Segments({ score, className = "" }: { score: number; className?: string }) {
  const t = tone(score * 10);
  return (
    <div className={`grid grid-cols-10 gap-0.5 ${className}`}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={`h-1 rounded-[1px] ${i < score ? t.bar : "bg-white/[0.07]"}`} />
      ))}
    </div>
  );
}

export function CriteriaBreakdown({ result }: { result: AnalysisResult }) {
  return (
    <section>
      <p className="font-mono text-xs uppercase tracking-widest text-zinc-600">Score</p>
      <h2 className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-white">How the number was built</h2>
      <p className="mt-2 text-sm leading-relaxed text-zinc-500">
        Weighted average of six criteria, each scored 0–10 against a fixed rubric.
        {result.score_samples?.length > 1 && (
          <>
            {" "}
            Each criterion is the median of {result.score_samples.length} independent passes (their totals:{" "}
            <span className="font-mono text-zinc-300">{result.score_samples.join(" · ")}</span>).
          </>
        )}
      </p>
      <ul className="mt-6 divide-y divide-white/[0.06] rounded-xl border border-white/10 bg-panel">
        {result.criteria.map((c) => (
          <li key={c.key} className="grid gap-x-6 gap-y-3 p-4 sm:grid-cols-[210px_1fr]">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-white">{c.label}</span>
                <span className="font-mono text-sm tabular-nums text-white">
                  {c.score}
                  <span className="text-zinc-600">/10</span>
                </span>
              </div>
              <Segments score={c.score} className="mt-2" />
              <div className="mt-2 font-mono text-[10px] text-zinc-600">weight {Math.round(c.weight * 10) / 10}%</div>
            </div>
            <div>
              <p className="text-xs text-zinc-600">{c.question}</p>
              <p className="mt-1 text-sm leading-relaxed text-zinc-400">{c.evidence}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
