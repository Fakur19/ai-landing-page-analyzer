import type { AnalysisResult } from "../../shared/schema";

export const bandColor = (score: number) =>
  score >= 85 ? "text-emerald-600" : score >= 70 ? "text-lime-600" : score >= 50 ? "text-amber-500" : "text-rose-600";

const barColor = (s: number) => (s >= 8 ? "bg-emerald-500" : s >= 6 ? "bg-lime-500" : s >= 4 ? "bg-amber-400" : "bg-rose-500");

export function ScoreRing({ score }: { score: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className={`relative h-36 w-36 shrink-0 ${bandColor(score)}`}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="#e2e8f0" strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-bold">{score}</span>
        <span className="text-xs text-slate-500">/ 100</span>
      </div>
    </div>
  );
}

export function CriteriaBreakdown({ result }: { result: AnalysisResult }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-semibold">Score breakdown</h3>
      <p className="text-xs text-slate-500">
        Weighted average of the criteria below, each scored 0–10 against a fixed rubric.
        {result.score_samples?.length > 1 && (
          <> Each criterion is the median of {result.score_samples.length} independent AI passes (their totals: {result.score_samples.join(" · ")}).</>
        )}
      </p>
      <ul className="mt-4 space-y-4">
        {result.criteria.map((c) => (
          <li key={c.key}>
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-medium" title={c.question}>
                {c.label} <span className="font-normal text-slate-400">· {c.weight}%</span>
              </span>
              <span className="font-semibold tabular-nums">{c.score}/10</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-slate-100">
              <div className={`h-2 rounded-full ${barColor(c.score)}`} style={{ width: `${c.score * 10}%` }} />
            </div>
            <p className="mt-1 text-xs text-slate-500">{c.evidence}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
