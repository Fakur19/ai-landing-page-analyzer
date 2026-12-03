import { forwardRef } from "react";
import type { AnalysisResult, Issue } from "../../shared/schema";

export const FOLD = 800;

export type Shot = NonNullable<AnalysisResult["screenshot"]>;

export const locatedIssues = (result: AnalysisResult) =>
  result.screenshot
    ? result.issues.filter((i) => i.rect && i.rect.w > 0 && i.rect.h > 0 && i.rect.y < result.screenshot!.height)
    : [];

/**
 * The screenshot with numbered markers. `visibleHeight` crops it (e.g. to the first screen).
 * Coordinates are page pixels, positioned with percentages so the canvas can be any width.
 * The highlighted issue gets a spotlight: everything else is dimmed by a huge box-shadow,
 * clipped by the canvas' overflow-hidden.
 */
const ShotCanvas = forwardRef<
  HTMLDivElement,
  {
    shot: Shot;
    issues: Issue[];
    highlight: number | null;
    visibleHeight?: number;
    showFold?: boolean;
    alt: string;
    onSelect: (n: number) => void;
    markerRefs?: React.RefObject<Record<number, HTMLElement | null>>;
  }
>(function ShotCanvas({ shot, issues, highlight, visibleHeight, showFold = true, alt, onSelect, markerRefs }, ref) {
  const visH = Math.min(visibleHeight ?? shot.height, shot.height);
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  return (
    <div ref={ref} className="relative w-full overflow-hidden bg-white" style={{ aspectRatio: `${shot.width} / ${visH}` }}>
      <div className="absolute left-0 top-0 w-full" style={{ height: pct(shot.height, visH) }}>
        <img src={shot.data_url} alt={alt} draggable={false} className="block h-full w-full select-none" />

        {showFold && shot.height > FOLD && visH > FOLD && (
          <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-signal" style={{ top: pct(FOLD, shot.height) }}>
            <span className="absolute right-2 top-1.5 rounded bg-black px-1.5 py-0.5 font-mono text-[10px] text-signal">FOLD · 800px</span>
          </div>
        )}

        {issues.map((i) => {
          const r = i.rect!;
          const on = highlight === i.n;
          const dimmed = highlight !== null && !on;
          return (
            <button
              key={i.n}
              type="button"
              ref={(el) => {
                if (markerRefs?.current) markerRefs.current[i.n] = el;
              }}
              onClick={() => onSelect(i.n)}
              aria-label={`Issue ${i.n}: ${i.title}`}
              className={`absolute rounded-[3px] transition-all duration-200 ${
                on
                  ? "z-20 ring-2 ring-signal shadow-[0_0_0_9999px_rgba(0,0,0,0.6)]"
                  : `z-10 ring-2 ring-signal/90 shadow-[0_0_0_1px_rgba(0,0,0,0.5)] hover:bg-signal/10 ${dimmed ? "opacity-0" : ""}`
              }`}
              style={{
                left: pct(Math.max(0, r.x), shot.width),
                top: pct(Math.max(0, r.y), shot.height),
                width: pct(Math.min(r.w, shot.width - Math.max(0, r.x)), shot.width),
                height: pct(Math.min(Math.max(r.h, 16), shot.height - Math.max(0, r.y)), shot.height),
              }}
            >
              <span
                className={`absolute -left-2.5 -top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-signal font-mono text-[11px] font-bold text-black shadow-[0_0_0_2px_rgba(0,0,0,0.85)] transition ${
                  on ? "scale-125" : ""
                }`}
              >
                {i.n}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
});

export default ShotCanvas;
