import { Eye, PenLine } from "lucide-react";
import type { AnalysisResult, Issue } from "../../shared/schema";
import ElementCrop from "./ElementCrop";

const SEVERITY: Record<Issue["severity"], { label: string; dot: string }> = {
  high: { label: "High impact", dot: "bg-rose-500" },
  medium: { label: "Medium impact", dot: "bg-amber-400" },
  low: { label: "Low impact", dot: "bg-zinc-300" },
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
  onHover,
  onExpand,
}: {
  result: AnalysisResult;
  active: number | null;
  onSelect: (n: number) => void;
  onHover: (n: number | null) => void;
  onExpand: (n: number) => void;
}) {
  const criterionLabel = Object.fromEntries(result.criteria.map((c) => [c.key, c.label]));
  const shot = result.screenshot;

  return (
    <ol className="space-y-4">
      {result.issues.map((i) => {
        const on = active === i.n;
        const located = !!(shot && i.rect && i.rect.w > 0 && i.rect.h > 0 && i.rect.y < shot.height);
        const where = [
          KIND_LABEL[i.element_kind] ?? i.element_kind,
          i.above_fold === true ? "First screen" : i.above_fold === false && i.rect ? `${Math.round(i.rect.y).toLocaleString()}px down` : null,
        ]
          .filter(Boolean)
          .join(" · ");

        return (
          <li
            key={i.n}
            id={`issue-${i.n}`}
            onClick={() => onSelect(i.n)}
            onMouseEnter={() => onHover(i.n)}
            onMouseLeave={() => onHover(null)}
            className={`scroll-mt-32 cursor-pointer rounded-2xl border bg-white p-5 transition sm:p-6 ${
              on ? "border-indigo-300 shadow-md ring-4 ring-indigo-50" : "border-zinc-200 hover:border-zinc-300 hover:shadow-sm"
            }`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition ${
                  on ? "bg-indigo-600 text-white" : "bg-zinc-900 text-white"
                }`}
              >
                {i.n}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-semibold leading-snug tracking-tight text-zinc-950">{i.title}</h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`h-1.5 w-1.5 rounded-full ${SEVERITY[i.severity].dot}`} />
                    {SEVERITY[i.severity].label}
                  </span>
                  {criterionLabel[i.criterion] && <span>{criterionLabel[i.criterion]}</span>}
                  {i.source === "visual" && (
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3 w-3" />
                      From the screenshot
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              {located && <ElementCrop issue={i} shot={shot!} onExpand={() => onExpand(i.n)} />}
              <figure className="rounded-lg bg-zinc-50 px-3 py-2.5">
                <figcaption className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">{where}</figcaption>
                <blockquote className="mt-1 line-clamp-3 text-sm text-zinc-800">“{i.quote}”</blockquote>
              </figure>
            </div>

            <dl className="mt-4 grid gap-4 text-sm leading-relaxed">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Why it matters</dt>
                <dd className="mt-1 text-zinc-700">{i.why_it_matters}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-zinc-400">How to fix it</dt>
                <dd className="mt-1 text-zinc-700">{i.fix}</dd>
              </div>
              {i.example_rewrite && (
                <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-2.5">
                  <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700">
                    <PenLine className="h-3 w-3" />
                    Suggested copy
                  </dt>
                  <dd className="mt-1 text-emerald-950">{i.example_rewrite}</dd>
                </div>
              )}
            </dl>
          </li>
        );
      })}
    </ol>
  );
}
