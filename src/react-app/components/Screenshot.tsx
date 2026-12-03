import { Maximize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AnalysisResult } from "../../shared/schema";
import ShotCanvas, { FOLD, locatedIssues } from "./ShotCanvas";

type View = "full" | "first";

/** Page viewer: the screenshot framed as a browser window, with issue markers. */
export default function Screenshot({
  result,
  highlight,
  onSelect,
  onExpand,
}: {
  result: AnalysisResult;
  highlight: number | null;
  onSelect: (n: number) => void;
  onExpand: (n: number | null) => void;
}) {
  const shot = result.screenshot!;
  const [view, setView] = useState<View>("full");
  const scroller = useRef<HTMLDivElement>(null);
  const markers = useRef<Record<number, HTMLElement | null>>({});
  const located = locatedIssues(result);
  const visible = view === "first" ? located.filter((i) => i.rect!.y < FOLD) : located;

  // Bring the highlighted element into view inside the viewer (not the page).
  useEffect(() => {
    if (highlight === null) return;
    const el = markers.current[highlight];
    const box = scroller.current;
    if (!el || !box) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: "smooth" });
  }, [highlight, view]);

  const host = (() => {
    try {
      const u = new URL(result.final_url);
      return u.host + (u.pathname !== "/" ? u.pathname : "");
    } catch {
      return result.final_url;
    }
  })();

  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-panel">
      <div className="flex items-center gap-3 border-b border-white/10 px-3 py-2">
        <div className="flex gap-1.5">
          <span className="h-2 w-2 rounded-full bg-white/15" />
          <span className="h-2 w-2 rounded-full bg-white/15" />
          <span className="h-2 w-2 rounded-full bg-white/15" />
        </div>
        <div className="min-w-0 flex-1 truncate rounded-md bg-black/50 px-2.5 py-1 font-mono text-[11px] text-zinc-400 ring-1 ring-white/[0.06]">
          {host}
        </div>
        <div className="flex shrink-0 rounded-md bg-black/50 p-0.5 font-mono text-[10px] ring-1 ring-white/[0.06]">
          {(["full", "first"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`rounded px-2 py-1 uppercase tracking-wider transition ${view === v ? "bg-white/10 text-white" : "text-zinc-500 hover:text-zinc-300"}`}
            >
              {v === "full" ? "Full page" : "First screen"}
            </button>
          ))}
        </div>
      </div>

      <div ref={scroller} className="thin-scroll max-h-[calc(100vh-13rem)] min-h-64 overflow-y-auto bg-black">
        <ShotCanvas
          shot={shot}
          issues={visible}
          highlight={highlight}
          visibleHeight={view === "first" ? FOLD : undefined}
          showFold={view === "full"}
          alt={`Screenshot of ${result.final_url}`}
          onSelect={onSelect}
          markerRefs={markers}
        />
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-white/10 px-4 py-2 font-mono text-[11px] text-zinc-500">
        <span>
          <span className="text-signal">
            {located.length}/{result.issues.length}
          </span>{" "}
          issues located · {shot.width}px
          {view === "first" && " · what the vision pass saw"}
        </span>
        <button
          type="button"
          onClick={() => onExpand(highlight)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <Maximize2 className="h-3 w-3" />
          EXPAND
        </button>
      </div>
    </div>
  );
}
