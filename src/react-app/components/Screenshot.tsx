import { Lock, Maximize2 } from "lucide-react";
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
    <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
      {/* Browser chrome */}
      <div className="flex items-center gap-3 border-b border-zinc-200 bg-zinc-50 px-3 py-2">
        <div className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-white px-2.5 py-1 text-xs text-zinc-500 ring-1 ring-zinc-200">
          <Lock className="h-3 w-3 shrink-0 text-zinc-400" />
          <span className="truncate">{host}</span>
        </div>
        <div className="flex shrink-0 rounded-md bg-zinc-200/70 p-0.5 text-xs font-medium">
          {(["full", "first"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`rounded px-2 py-0.5 transition ${view === v ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"}`}
            >
              {v === "full" ? "Full page" : "First screen"}
            </button>
          ))}
        </div>
      </div>

      <div ref={scroller} className="thin-scroll max-h-[calc(100vh-14rem)] min-h-64 overflow-y-auto bg-zinc-100">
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

      <div className="flex items-center justify-between gap-3 border-t border-zinc-200 px-4 py-2.5 text-xs text-zinc-500">
        <span>
          <span className="font-medium text-zinc-700">
            {located.length} of {result.issues.length}
          </span>{" "}
          issues located · rendered at {shot.width}px
          {view === "first" && " · what the vision pass saw"}
        </span>
        <button
          type="button"
          onClick={() => onExpand(highlight)}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-medium text-zinc-700 transition hover:bg-zinc-100"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          Expand
        </button>
      </div>
    </div>
  );
}
