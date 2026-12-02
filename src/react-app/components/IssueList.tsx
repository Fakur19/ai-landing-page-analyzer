import type { AnalysisResult, Issue } from "../../shared/schema";

const SEVERITY: Record<Issue["severity"], string> = {
  high: "bg-rose-100 text-rose-800",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-slate-100 text-slate-700",
};

const KIND_LABEL: Record<string, string> = {
  heading: "Heading",
  text: "Text",
  cta: "Button / CTA",
  links: "Link list",
  embed: "Embedded widget",
  nav: "Navigation",
  form: "Form",
  image: "Image",
  footer: "Footer",
};

export default function IssueList({
  result,
  active,
  onSelect,
}: {
  result: AnalysisResult;
  active: number | null;
  onSelect: (n: number) => void;
}) {
  const criterionLabel = Object.fromEntries(result.criteria.map((c) => [c.key, c.label]));
  return (
    <ol className="space-y-4">
      {result.issues.map((i) => (
        <li
          key={i.n}
          id={`issue-${i.n}`}
          onClick={() => onSelect(i.n)}
          className={`cursor-pointer rounded-xl border bg-white p-5 transition ${active === i.n ? "border-rose-400 ring-4 ring-rose-100" : "border-slate-200 hover:border-slate-300"}`}
        >
          <div className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-600 text-sm font-bold text-white">{i.n}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{i.title}</h3>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${SEVERITY[i.severity]}`}>{i.severity}</span>
                {i.source === "visual" && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">visual</span>}
              </div>

              <div className="mt-3 rounded-lg border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-sm">
                <div className="mb-1 text-xs text-slate-500">
                  Where: {KIND_LABEL[i.element_kind] ?? i.element_kind}
                  {i.above_fold === true && " · first screen"}
                  {i.above_fold === false && i.rect && ` · ${Math.round(i.rect.y)}px down the page`}
                  {criterionLabel[i.criterion] && ` · ${criterionLabel[i.criterion]}`}
                </div>
                <q className="text-slate-800">{i.quote}</q>
              </div>

              <dl className="mt-3 space-y-2 text-sm">
                <div>
                  <dt className="font-medium text-slate-700">Why it matters</dt>
                  <dd className="text-slate-600">{i.why_it_matters}</dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-700">Fix</dt>
                  <dd className="text-slate-600">{i.fix}</dd>
                </div>
                {i.example_rewrite && (
                  <div>
                    <dt className="font-medium text-slate-700">Example</dt>
                    <dd className="rounded-md bg-emerald-50 px-3 py-2 text-emerald-900">{i.example_rewrite}</dd>
                  </div>
                )}
              </dl>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
