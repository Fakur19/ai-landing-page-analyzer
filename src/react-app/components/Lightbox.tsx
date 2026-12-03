import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { AnalysisResult } from "../../shared/schema";
import ShotCanvas, { locatedIssues } from "./ShotCanvas";

/** Full-size screenshot (1280px) with the same markers; Esc closes, ←/→ step through issues. */
export default function Lightbox({
  result,
  current,
  onChange,
  onClose,
}: {
  result: AnalysisResult;
  current: number | null;
  onChange: (n: number | null) => void;
  onClose: () => void;
}) {
  const shot = result.screenshot!;
  const located = locatedIssues(result);
  const scroller = useRef<HTMLDivElement>(null);
  const markers = useRef<Record<number, HTMLElement | null>>({});
  const idx = located.findIndex((i) => i.n === current);
  const issue = idx >= 0 ? located[idx] : null;

  const step = (d: number) => {
    if (!located.length) return;
    const next = idx < 0 ? (d > 0 ? 0 : located.length - 1) : (idx + d + located.length) % located.length;
    onChange(located[next].n);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  });

  useEffect(() => {
    if (current === null) return;
    const el = markers.current[current];
    const box = scroller.current;
    if (!el || !box) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: "smooth" });
  }, [current]);

  // Portal to <body>: an animated (transformed) ancestor would otherwise trap `position: fixed`.
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Full-page screenshot">
      <div className="flex items-center gap-3 px-4 py-3 text-white">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => step(-1)} className="rounded-md p-1.5 hover:bg-white/10" aria-label="Previous issue">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => step(1)} className="rounded-md p-1.5 hover:bg-white/10" aria-label="Next issue">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
        <div className="min-w-0 flex-1 text-sm">
          {issue ? (
            <span className="flex items-center gap-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-signal font-mono text-[11px] font-bold text-black">{issue.n}</span>
              <span className="truncate font-medium">{issue.title}</span>
            </span>
          ) : (
            <span className="font-mono text-xs text-zinc-400">FULL PAGE · ← → to step through the issues · ESC to close</span>
          )}
        </div>
        <button type="button" onClick={onClose} className="rounded-md p-1.5 hover:bg-white/10" aria-label="Close">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div
        ref={scroller}
        className="thin-scroll flex-1 overflow-y-auto px-4 pb-8"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="mx-auto overflow-hidden rounded-lg ring-1 ring-white/10" style={{ maxWidth: shot.width }}>
          <ShotCanvas
            shot={shot}
            issues={located}
            highlight={current}
            alt={`Full-page screenshot of ${result.final_url}`}
            onSelect={(n) => onChange(n === current ? null : n)}
            markerRefs={markers}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}
