import type { AnalysisResult } from "../../shared/schema";

/** One colour scale for the whole app: overall score (0–100) and criterion scores (0–10). */
export function tone(score100: number) {
  if (score100 >= 85) return { text: "text-emerald-600", bar: "bg-emerald-500", soft: "bg-emerald-50 text-emerald-700 ring-emerald-600/15", stroke: "#10b981" };
  if (score100 >= 70) return { text: "text-lime-600", bar: "bg-lime-500", soft: "bg-lime-50 text-lime-700 ring-lime-600/15", stroke: "#84cc16" };
  if (score100 >= 50) return { text: "text-amber-600", bar: "bg-amber-400", soft: "bg-amber-50 text-amber-700 ring-amber-600/15", stroke: "#f59e0b" };
  return { text: "text-rose-600", bar: "bg-rose-500", soft: "bg-rose-50 text-rose-700 ring-rose-600/15", stroke: "#f43f5e" };
}

export function ScoreRing({ score, size = 128 }: { score: number; size?: number }) {
  const r = 54;
  const c = 2 * Math.PI * r;
  const t = tone(score);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="#f4f4f5" strokeWidth="7" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={t.stroke}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={`${(score / 100) * c} ${c}`}
          className="transition-[stroke-dasharray] duration-1000"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-semibold tabular-nums tracking-tight text-zinc-950">{score}</span>
        <span className="text-[11px] text-zinc-400">out of 100</span>
      </div>
    </div>
  );
}

export function BandPill({ result }: { result: AnalysisResult }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tone(result.score).soft}`}>
      {result.band}
    </span>
  );
}

/** Compact bars next to the score, so the number explains itself at a glance. */
export function MiniBreakdown({ result }: { result: AnalysisResult }) {
  return (
    <ul className="space-y-2.5">
      {result.criteria.map((c) => (
        <li key={c.key} title={c.question}>
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <span className="truncate text-zinc-600">{c.label}</span>
            <span className="shrink-0 tabular-nums font-medium text-zinc-900">
              {c.score}
              <span className="text-zinc-400">/10</span>
            </span>
          </div>
          <div className="mt-1 h-1 rounded-full bg-zinc-100">
            <div className={`h-1 rounded-full ${tone(c.score * 10).bar}`} style={{ width: `${c.score * 10}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function CriteriaBreakdown({ result }: { result: AnalysisResult }) {
  return (
    <section>
      <h2 className="text-base font-semibold tracking-tight">How the score was built</h2>
      <p className="mt-1 text-sm text-zinc-500">
        Weighted average of six criteria, each scored 0–10 against a fixed rubric.
        {result.score_samples?.length > 1 && (
          <>
            {" "}
            Each criterion is the median of {result.score_samples.length} independent AI passes (their totals:{" "}
            <span className="tabular-nums">{result.score_samples.join(" · ")}</span>).
          </>
        )}
      </p>
      <ul className="mt-5 divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white">
        {result.criteria.map((c) => (
          <li key={c.key} className="grid gap-x-6 gap-y-2 p-4 sm:grid-cols-[220px_1fr]">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium">{c.label}</span>
                <span className="tabular-nums text-sm font-semibold">
                  {c.score}
                  <span className="font-normal text-zinc-400">/10</span>
                </span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-zinc-100">
                <div className={`h-1.5 rounded-full ${tone(c.score * 10).bar}`} style={{ width: `${c.score * 10}%` }} />
              </div>
              <div className="mt-1.5 text-xs text-zinc-400">Weight {c.weight}%</div>
            </div>
            <div>
              <p className="text-xs text-zinc-400">{c.question}</p>
              <p className="mt-1 text-sm leading-relaxed text-zinc-600">{c.evidence}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
