import { useEffect, useRef, useState } from "react";

/**
 * The hero visual is a real result, not an illustration: the first screen of lingscars.com as the
 * analyzer rendered it, with two of the issues it found there (rects come from the saved analysis).
 * A scan line sweeps down; above it the page shows in colour, below it as an ordered-dither pixel
 * field, and each finding is pinned as the scan passes it.
 */
const W = 1280;
const H = 800;
const IMAGE = "/media/hero-lingscars.webp";
const MARKERS = [
  {
    n: 1,
    rect: { x: 806, y: 168, w: 406, h: 575 },
    severity: "High",
    criterion: "Call to action",
    title: "“Get deals” doesn’t say what happens after the click",
    side: "left" as const,
  },
  {
    n: 2,
    rect: { x: 190, y: 779, w: 900, h: 21 },
    severity: "High",
    criterion: "Trust & proof",
    title: "The 5.0 Feefo rating sits below the fold, far from the form",
    side: "above" as const,
  },
];

const SCAN_MS = 2800;
const HOLD_MS = 6500;
const REWIND_MS = 700;
const CYCLE = SCAN_MS + HOLD_MS + REWIND_MS;

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const pct = (v: number, of: number) => `${(v / of) * 100}%`;

export default function ScanHero() {
  const dither = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [scan, setScan] = useState(() => (matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 0)); // 0..1 scan line position
  const [reveal, setReveal] = useState(1); // opacity of the colour layer (fades during rewind)
  const [running, setRunning] = useState(false);

  // Ordered-dither rendering of the screenshot, drawn once.
  useEffect(() => {
    const img = new Image();
    img.src = IMAGE;
    img.onload = () => {
      const cell = 5;
      const gw = W / cell;
      const gh = H / cell;
      const off = document.createElement("canvas");
      off.width = gw;
      off.height = gh;
      const octx = off.getContext("2d", { willReadFrequently: true })!;
      octx.drawImage(img, 0, 0, gw, gh);
      const px = octx.getImageData(0, 0, gw, gh).data;
      const c = dither.current;
      if (!c) return;
      const ctx = c.getContext("2d")!;
      ctx.clearRect(0, 0, W, H);
      for (let y = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++) {
          const i = (y * gw + x) * 4;
          const lum = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
          const v = Math.min(1, Math.max(0, (lum - 0.12) * 1.25));
          if (v <= BAYER4[(y % 4) * 4 + (x % 4)]) continue;
          ctx.fillStyle = v > 0.72 ? "rgba(205,250,80,0.72)" : v > 0.45 ? "rgba(205,250,80,0.4)" : "rgba(161,161,170,0.28)";
          ctx.fillRect(x * cell, y * cell, cell - 1, cell - 1);
        }
      }
    };
  }, []);

  // Scan loop (only while visible; a static, fully revealed frame for reduced motion).
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = frame.current;
    if (!el) return;
    let raf = 0;
    let start = 0;
    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    io.observe(el);
    setRunning(true);
    const tick = (now: number) => {
      if (!start) start = now;
      if (visible) {
        const t = (now - start) % CYCLE;
        if (t < SCAN_MS) {
          setScan(ease(t / SCAN_MS));
          setReveal(1);
        } else if (t < SCAN_MS + HOLD_MS) {
          setScan(1);
          setReveal(1);
        } else {
          setScan(1);
          setReveal(1 - (t - SCAN_MS - HOLD_MS) / REWIND_MS);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);

  const scanY = scan * H;
  const rewinding = reveal < 1;
  const scanning = running && scan < 1;
  const shown = MARKERS.filter((m) => !rewinding && scanY >= m.rect.y + Math.min(m.rect.h, 40));
  const status = scanning ? `SCANNING ${String(Math.round(scan * 100)).padStart(2, "0")}%` : "59/100 · 5 ISSUES";

  return (
    <figure className="relative isolate mb-32">
      <div ref={frame} className="relative overflow-hidden rounded-xl border border-white/10 bg-black shadow-[0_40px_120px_-40px_rgba(205,250,80,0.25)]">
        {/* Window bar */}
        <div className="flex items-center gap-3 border-b border-white/10 bg-panel px-4 py-2.5 font-mono text-[11px] text-zinc-500">
          <div className="flex gap-1.5">
            <span className="h-2 w-2 rounded-full bg-white/15" />
            <span className="h-2 w-2 rounded-full bg-white/15" />
            <span className="h-2 w-2 rounded-full bg-white/15" />
          </div>
          <span className="min-w-0 truncate text-zinc-400">lingscars.com</span>
          <span className="hidden text-zinc-600 sm:inline">1280×800 · first screen</span>
          <span className="ml-auto flex shrink-0 items-center gap-2 tabular-nums">
            <span className={`h-1.5 w-1.5 rounded-full ${scanning ? "animate-blink bg-signal" : "bg-signal"}`} />
            <span className={scanning ? "text-signal" : "text-zinc-300"}>
              {status}
              {!scanning && <span className="hidden sm:inline"> · ALL QUOTES VERIFIED</span>}
            </span>
          </span>
        </div>

        <div className="relative" style={{ aspectRatio: `${W} / ${H}` }}>
          <canvas ref={dither} width={W} height={H} className="absolute inset-0 h-full w-full" aria-hidden="true" />
          <img
            src={IMAGE}
            alt="The first screen of lingscars.com as rendered by the analyzer, with two findings marked"
            className="absolute inset-0 h-full w-full"
            style={{ clipPath: `inset(0 0 ${100 - scan * 100}% 0)`, opacity: reveal }}
          />

          {/* Scan line with a short trail */}
          {scanning && (
            <div className="pointer-events-none absolute inset-x-0" style={{ top: pct(scanY, H) }}>
              <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-signal/20" />
              <div className="absolute inset-x-0 -top-px h-0.5 bg-signal shadow-[0_0_24px_4px_rgba(205,250,80,0.6)]" />
            </div>
          )}

          {MARKERS.map((m) => {
            const on = shown.includes(m);
            return (
              <div key={m.n} className={`pointer-events-none absolute transition-opacity duration-500 ${on ? "opacity-100" : "opacity-0"}`} style={{ inset: 0 }}>
                <div
                  className="absolute rounded-[3px] ring-2 ring-signal shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
                  style={{ left: pct(m.rect.x, W), top: pct(m.rect.y, H), width: pct(m.rect.w, W), height: pct(m.rect.h, H) }}
                >
                  <span className="absolute -left-3 -top-3 flex h-6 w-6 items-center justify-center rounded-full bg-signal font-mono text-[11px] font-bold text-black">
                    {m.n}
                  </span>
                </div>
                <div
                  className={`absolute hidden w-[30%] rounded-lg border border-signal/30 bg-black/85 p-3 backdrop-blur-sm transition-transform duration-500 md:block ${on ? "translate-y-0" : "translate-y-2"}`}
                  style={
                    m.side === "left"
                      ? { right: pct(W - m.rect.x + 20, W), top: pct(m.rect.y + 40, H) }
                      : { left: pct(m.rect.x, W), bottom: pct(H - m.rect.y + 22, H) }
                  }
                >
                  <div className="font-mono text-[10px] uppercase tracking-wider text-signal">
                    {String(m.n).padStart(2, "0")} · {m.severity} · {m.criterion}
                  </div>
                  <div className="mt-1 text-[13px] font-medium leading-snug text-white">{m.title}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <PixelGlow />
    </figure>
  );
}

/** Dithered glow under the frame, so the "pixel" language continues outside the screenshot. */
function PixelGlow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const cell = 6;
    const gw = Math.floor(c.width / cell);
    const gh = Math.floor(c.height / cell);
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const dx = (x - gw / 2) / (gw * 0.42);
        const dy = y / (gh * 0.9);
        const v = Math.max(0, 1 - dx * dx - dy * 1.15) * (0.75 + rand() * 0.25);
        if (v <= BAYER4[(y % 4) * 4 + (x % 4)]) continue;
        ctx.fillStyle = v > 0.6 ? "rgba(205,250,80,0.55)" : "rgba(205,250,80,0.22)";
        ctx.fillRect(x * cell, y * cell, cell - 1, cell - 1);
      }
    }
  }, []);
  return (
    <canvas
      ref={ref}
      width={1440}
      height={132}
      aria-hidden="true"
      className="pointer-events-none absolute left-1/2 top-full -z-10 mt-3 h-auto w-[92%] -translate-x-1/2 opacity-70"
    />
  );
}
