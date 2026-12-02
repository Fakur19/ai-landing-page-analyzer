import { useState } from "react";
import type { AnalysisResult } from "../../shared/schema";
import IssueList from "./IssueList";
import { CriteriaBreakdown, ScoreRing, bandColor } from "./ScoreCard";
import Screenshot from "./Screenshot";

export default function Results({ result, onRefresh }: { result: AnalysisResult; onRefresh: () => void }) {
  const [active, setActive] = useState<number | null>(null);
  const select = (n: number) => {
    setActive(n);
    document.getElementById(`issue-${n}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const s = result.summary;

  return (
    <div className="space-y-6">
      {/* Overview */}
      <section className="flex flex-col gap-6 rounded-xl border border-slate-200 bg-white p-6 md:flex-row md:items-center">
        <ScoreRing score={result.score} />
        <div className="min-w-0 flex-1">
          <div className={`text-sm font-semibold uppercase tracking-wide ${bandColor(result.score)}`}>{result.band}</div>
          <h2 className="mt-1 break-words text-xl font-semibold">{result.page.title || result.final_url}</h2>
          <a href={result.final_url} target="_blank" rel="noreferrer" className="break-all text-sm text-indigo-600 hover:underline">
            {result.final_url}
          </a>
          <p className="mt-3 text-slate-700">{s.offer}</p>
          <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
            <Fact label="Page type" value={s.page_type} />
            <Fact label="Audience" value={s.audience} />
            <Fact label="Primary action" value={`${s.primary_action}${s.primary_cta_text ? ` (“${s.primary_cta_text}”)` : ""}`} />
          </dl>
          {s.key_points.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {s.key_points.map((k) => (
                <li key={k} className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">
                  {k}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {(result.warnings.length > 0 || result.cached) && (
        <div className="space-y-2">
          {result.cached && (
            <div className="flex items-center justify-between rounded-lg bg-sky-50 px-4 py-2 text-sm text-sky-900">
              <span>Showing a result from the last 10 minutes.</span>
              <button onClick={onRefresh} className="font-medium underline">
                Re-analyze
              </button>
            </div>
          )}
          {result.warnings.map((w) => (
            <div key={w} className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-900">
              {w}
            </div>
          ))}
        </div>
      )}

      {/* Issues + screenshot */}
      <section className={`grid gap-6 ${result.screenshot ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : ""}`}>
        <div>
          <h2 className="mb-3 text-lg font-semibold">What to fix first</h2>
          <IssueList result={result} active={active} onSelect={select} />
        </div>
        {result.screenshot && (
          <div className="lg:sticky lg:top-4 lg:self-start">
            <h2 className="mb-3 text-lg font-semibold">On the page</h2>
            <Screenshot result={result} active={active} onSelect={select} />
          </div>
        )}
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <CriteriaBreakdown result={result} />
        <PageFacts result={result} />
      </section>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-slate-800">{value}</dd>
    </div>
  );
}

function PageFacts({ result }: { result: AnalysisResult }) {
  const p = result.page;
  const v = result.visual;
  const rows: [string, string][] = [
    ["Readable words", String(p.word_count)],
    ["H1 headline", p.h1[0] ?? "none"],
    ["Calls to action", `${p.cta_count}${p.cta_above_fold !== null ? ` (${p.cta_above_fold} on first screen)` : ""}`],
    ["Forms", p.form_count ? `${p.form_count} (largest: ${p.max_form_fields} fields)` : "none"],
    ["Navigation links", String(p.nav_links)],
    ["Images without alt text", `${p.images_missing_alt} of ${p.images}`],
    ["Analyzed with", result.render_mode === "browser" ? "Headless browser + vision" : "Raw HTML only"],
  ];
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-semibold">Measured on the page</h3>
      <p className="text-xs text-slate-500">Counted by code, not by the AI.</p>
      <dl className="mt-4 divide-y divide-slate-100 text-sm">
        {rows.map(([k, val]) => (
          <div key={k} className="flex justify-between gap-4 py-2">
            <dt className="text-slate-500">{k}</dt>
            <dd className="text-right font-medium text-slate-800">{val}</dd>
          </div>
        ))}
      </dl>
      {v && v.observations.length > 0 && (
        <>
          <h4 className="mt-5 text-sm font-semibold">First-screen visual notes</h4>
          <ul className="mt-2 space-y-1 text-sm">
            {v.observations.map((o, i) => (
              <li key={i} className="flex gap-2">
                <span className={o.assessment === "positive" ? "text-emerald-600" : o.assessment === "negative" ? "text-rose-600" : "text-slate-400"}>
                  {o.assessment === "positive" ? "+" : o.assessment === "negative" ? "−" : "•"}
                </span>
                <span className="text-slate-700">{o.detail}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
