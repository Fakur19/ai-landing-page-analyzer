import type { AnalysisResult, Issue } from "../../shared/schema";
import ElementCrop from "./ElementCrop";

const SEVERITY: Record<Issue["severity"], { label: string; cls: string }> = {
  high: { label: "HIGH", cls: "text-rose-400 bg-rose-500/10 ring-rose-500/25" },
  medium: { label: "MEDIUM", cls: "text-amber-300 bg-amber-400/10 ring-amber-400/25" },
  low: { label: "LOW", cls: "text-zinc-400 bg-white/5 ring-white/10" },
};

const KIND_LABEL: Record<string, string> = {
  heading: "heading",
  text: "text",
  cta: "button",
  links: "link list",
  embed: "embedded widget",
  nav: "navigation",
  form: "form",
  image: "image",
  footer: "footer",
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
          i.element_id,
          KIND_LABEL[i.element_kind] ?? i.element_kind,
          i.above_fold === true ? "first screen" : i.above_fold === false && i.rect ? `${Math.round(i.rect.y).toLocaleString()}px down` : null,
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
            className={`scroll-mt-24 cursor-pointer rounded-xl border bg-panel p-5 transition sm:p-6 ${
              on ? "border-signal/40 shadow-[0_0_0_4px_rgba(205,250,80,0.06)]" : "border-white/10 hover:border-white/20"
            }`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold transition ${
                  on ? "bg-signal text-black" : "bg-white/10 text-white"
                }`}
              >
                {i.n}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-semibold leading-snug tracking-tight text-white">{i.title}</h3>
                <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10px]">
                  <span className={`rounded px-1.5 py-0.5 ring-1 ring-inset ${SEVERITY[i.severity].cls}`}>{SEVERITY[i.severity].label}</span>
                  {criterionLabel[i.criterion] && <span className="uppercase tracking-wider text-zinc-500">{criterionLabel[i.criterion]}</span>}
                  {i.source === "visual" && <span className="uppercase tracking-wider text-zinc-500">· from screenshot</span>}
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              {located && <ElementCrop issue={i} shot={shot!} onExpand={() => onExpand(i.n)} />}
              <figure className="rounded-lg border border-white/[0.06] bg-black/40 px-3 py-2.5">
                <figcaption className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-zinc-600">
                  <span className="text-signal">✓ verified quote</span>
                  <span>{where}</span>
                </figcaption>
                <blockquote className="mt-1.5 line-clamp-3 text-sm text-zinc-200">“{i.quote}”</blockquote>
              </figure>
            </div>

            <dl className="mt-5 grid gap-4 text-sm leading-relaxed">
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-zinc-600">Why it matters</dt>
                <dd className="mt-1 text-zinc-300">{i.why_it_matters}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-zinc-600">Fix</dt>
                <dd className="mt-1 text-zinc-300">{i.fix}</dd>
              </div>
              {i.example_rewrite && (
                <div className="rounded-lg border border-signal/20 bg-signal/[0.05] px-3 py-2.5">
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-signal">Suggested copy</dt>
                  <dd className="mt-1 text-white">{i.example_rewrite}</dd>
                </div>
              )}
            </dl>
          </li>
        );
      })}
    </ol>
  );
}
