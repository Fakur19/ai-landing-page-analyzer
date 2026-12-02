import { useEffect, useRef } from "react";
import type { AnalysisResult } from "../../shared/schema";

const FOLD = 800;

/** Full-page screenshot with numbered boxes on the elements each issue refers to. */
export default function Screenshot({
  result,
  active,
  onSelect,
}: {
  result: AnalysisResult;
  active: number | null;
  onSelect: (n: number) => void;
}) {
  const shot = result.screenshot!;
  const scroller = useRef<HTMLDivElement>(null);
  const markers = useRef<Record<number, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (active === null) return;
    const el = markers.current[active];
    const box = scroller.current;
    if (el && box) box.scrollTo({ top: el.offsetTop - box.clientHeight / 3, behavior: "smooth" });
  }, [active]);

  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const located = result.issues.filter((i) => i.rect && i.rect.w > 0 && i.rect.h > 0 && i.rect.y < shot.height);

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
        <span>Page as rendered at {shot.width}px wide</span>
        <span>{located.length} of {result.issues.length} issues located on the page</span>
      </div>
      <div ref={scroller} className="max-h-[75vh] overflow-y-auto">
        <div className="relative">
          <img src={shot.data_url} alt={`Screenshot of ${result.final_url}`} className="block w-full" />
          {shot.height > FOLD && (
            <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-fuchsia-500" style={{ top: pct(FOLD, shot.height) }}>
              <span className="absolute right-1 top-0.5 rounded bg-fuchsia-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">fold (first screen)</span>
            </div>
          )}
          {located.map((i) => {
            const r = i.rect!;
            const isActive = active === i.n;
            return (
              <button
                key={i.n}
                ref={(el) => {
                  markers.current[i.n] = el;
                }}
                onClick={() => onSelect(i.n)}
                aria-label={`Issue ${i.n}: ${i.title}`}
                className={`absolute rounded-sm border-2 transition ${isActive ? "border-rose-600 bg-rose-500/20 ring-4 ring-rose-300/60" : "border-rose-500/80 bg-rose-500/5 hover:bg-rose-500/15"}`}
                style={{
                  left: pct(r.x, shot.width),
                  top: pct(r.y, shot.height),
                  width: pct(Math.min(r.w, shot.width - r.x), shot.width),
                  height: pct(Math.min(Math.max(r.h, 16), shot.height - r.y), shot.height),
                }}
              >
                <span className="absolute -left-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-xs font-bold text-white shadow">
                  {i.n}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
