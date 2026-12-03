import { Maximize2 } from "lucide-react";
import type { Issue, Rect } from "../../shared/schema";

const PAD = 36;
const MIN_W = 640;
const MIN_H = 140;
const MAX_ASPECT = 0.75; // crop height ≤ 3/4 of its width, so thumbnails stay compact
const MIN_ASPECT = 0.24; // …and ≥ ~1/4, so full-width elements don't become thin strips

/**
 * Region of the full-page screenshot around an element, with some surrounding context.
 * Tall elements widen the crop (zooming out) so the whole element fits; only elements taller
 * than the full page width allows are cut, keeping their top part.
 */
export function cropAround(r: Rect, shotW: number, shotH: number) {
  const x0 = Math.max(0, r.x);
  const x1 = Math.min(shotW, r.x + r.w);
  const y0 = Math.max(0, r.y);
  const y1 = Math.min(shotH, r.y + Math.max(r.h, 12));
  const needH = y1 - y0 + 2 * PAD;

  const width = Math.min(shotW, Math.max(MIN_W, x1 - x0 + 2 * PAD, needH / MAX_ASPECT));
  const cx0 = Math.max(0, Math.min(shotW - width, (x0 + x1) / 2 - width / 2));

  const height = Math.min(shotH, Math.max(MIN_H, width * MIN_ASPECT, Math.min(needH, width * MAX_ASPECT)));
  const centred = needH <= height ? (y0 + y1) / 2 - height / 2 : y0 - PAD;
  const cy0 = Math.max(0, Math.min(shotH - height, centred));

  return { x: cx0, y: cy0, w: width, h: height };
}

/**
 * Pure-CSS crop: the container has the crop's aspect ratio and the full screenshot is positioned
 * inside it with percentages, so it scales with the card and needs no canvas or DOM measuring.
 */
export default function ElementCrop({
  issue,
  shot,
  onExpand,
}: {
  issue: Issue;
  shot: { data_url: string; width: number; height: number };
  onExpand: () => void;
}) {
  const r = issue.rect!;
  const c = cropAround(r, shot.width, shot.height);
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const box = {
    left: pct(Math.max(0, r.x) - c.x, c.w),
    top: pct(Math.max(0, r.y) - c.y, c.h),
    width: pct(Math.min(r.w, shot.width - Math.max(0, r.x)), c.w),
    height: pct(Math.min(Math.max(r.h, 12), c.y + c.h - Math.max(0, r.y)), c.h),
  };

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onExpand();
      }}
      className="group/crop relative block w-full overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 text-left"
      style={{ aspectRatio: `${c.w} / ${c.h}` }}
      aria-label={`Show issue ${issue.n} on the full page`}
    >
      <img
        src={shot.data_url}
        alt=""
        loading="lazy"
        draggable={false}
        className="absolute max-w-none select-none"
        style={{
          width: pct(shot.width, c.w),
          height: pct(shot.height, c.h),
          left: pct(-c.x, c.w),
          top: pct(-c.y, c.h),
        }}
      />
      <span className="pointer-events-none absolute rounded-[3px] ring-2 ring-indigo-600 ring-offset-1 ring-offset-white/60" style={box} />
      <span className="pointer-events-none absolute inset-0 bg-zinc-950/0 transition group-hover/crop:bg-zinc-950/5" />
      <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-white/90 px-2 py-1 text-[11px] font-medium text-zinc-700 opacity-0 shadow-sm ring-1 ring-zinc-200 transition group-hover/crop:opacity-100">
        <Maximize2 className="h-3 w-3" />
        View on page
      </span>
    </button>
  );
}
