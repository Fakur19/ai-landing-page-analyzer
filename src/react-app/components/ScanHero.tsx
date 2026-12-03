import { useEffect, useRef, useState } from "react";

/**
 * The hero visual is made of real results, not illustrations: the first screen of three saved
 * analyses, each as the analyzer rendered it, with two of the issues it found there (rects come
 * from the saved analysis). A scan line sweeps down; above it the page shows in colour, below it as
 * an ordered-dither pixel field, and each finding is pinned as the scan passes it. Then the next
 * page is scanned.
 */
const W = 1280;
const H = 800;

type Marker = {
  n: number;
  rect: { x: number; y: number; w: number; h: number };
  severity: string;
  criterion: string;
  title: string;
  /** Where the caption sits, in screenshot pixels (kept off the element itself). */
  label: { left: number; top: number };
};
type Slide = { host: string; image: string; score: number; issues: number; markers: Marker[] };

const SLIDES: Slide[] = [
  {
    host: "shopify.com/free-trial",
    image: "/media/hero-shopify.webp",
    score: 62,
    issues: 5,
    markers: [
      {
        n: 1,
        rect: { x: 434, y: 291, w: 413, h: 100 },
        severity: "High",
        criterion: "Clarity of offer",
        title: "The headline doesn’t say what Shopify is or what you get",
        label: { left: 30, top: 300 },
      },
      {
        n: 3,
        rect: { x: 432, y: 490, w: 437, h: 36 },
        severity: "High",
        criterion: "Trust & proof",
        title: "No trust signals next to the email sign-up form",
        label: { left: 890, top: 470 },
      },
    ],
  },
  {
    host: "bigbarker.com",
    image: "/media/hero-bigbarker.webp",
    score: 76,
    issues: 5,
    markers: [
      {
        n: 1,
        rect: { x: 51, y: 208, w: 521, h: 16 },
        severity: "High",
        criterion: "Trust & proof",
        title: "“Clinically proved” is claimed, but nothing on the first screen backs it up",
        label: { left: 51, top: 486 },
      },
      {
        n: 3,
        rect: { x: 326, y: 10, w: 629, h: 20 },
        severity: "Medium",
        criterion: "Call to action",
        title: "The quiz in the announcement bar competes with “Shop all beds”",
        label: { left: 862, top: 104 },
      },
    ],
  },
  {
    host: "bugareka.netlify.app",
    image: "/media/hero-bugareka.webp",
    score: 62,
    issues: 5,
    markers: [
      {
        n: 3,
        rect: { x: 424, y: 417, w: 217, h: 54 },
        severity: "Medium",
        criterion: "Call to action",
        title: "“Jadwalkan Demo” isn’t backed by any value or risk reducer",
        label: { left: 24, top: 500 },
      },
      {
        n: 4,
        rect: { x: 1084, y: 14, w: 172, h: 40 },
        severity: "Medium",
        criterion: "Call to action",
        title: "“Konsultasi Gratis” in the header competes with the demo CTA",
        label: { left: 872, top: 70 },
      },
    ],
  },
];

const SCAN_MS = 2800;
const HOLD_MS = 6500;
const REWIND_MS = 700;
const CYCLE = SCAN_MS + HOLD_MS + REWIND_MS;

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const pct = (v: number, of: number) => `${(v / of) * 100}%`;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Ordered-dither rendering of a screenshot, drawn once per slide onto its own canvas. */
function ditherOf(img: HTMLImageElement) {
  const cell = 5;
  const gw = W / cell;
  const gh = H / cell;
  const off = document.createElement("canvas");
  off.width = gw;
  off.height = gh;
  const octx = off.getContext("2d", { willReadFrequently: true })!;
  octx.drawImage(img, 0, 0, gw, gh);
  const px = octx.getImageData(0, 0, gw, gh).data;
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d")!;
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
  return out;
}

export default function ScanHero() {
  const dither = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const cache = useRef<Record<number, HTMLCanvasElement>>({});
  const clock = useRef(0); // ms into the current slide's cycle
  const [idx, setIdx] = useState(0);
  const [ready, setReady] = useState(0); // bumps when a slide's dither canvas is built
  const [scan, setScan] = useState(() => (reducedMotion() ? 1 : 0)); // 0..1 scan line position
  const [reveal, setReveal] = useState(1); // opacity of the colour layer (fades during rewind)
  const [progress, setProgress] = useState(0); // 0..1 through the current slide
  const [running, setRunning] = useState(false);
  const slide = SLIDES[idx];

  // Load every screenshot up front (no flash when switching) and build its dither field.
  useEffect(() => {
    SLIDES.forEach((s, i) => {
      const img = new Image();
      img.src = s.image;
      img.onload = () => {
        cache.current[i] = ditherOf(img);
        setReady((r) => r + 1);
      };
    });
  }, []);

  useEffect(() => {
    const c = dither.current;
    const src = cache.current[idx];
    if (!c) return;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, W, H);
    if (src) ctx.drawImage(src, 0, 0);
  }, [idx, ready]);

  // Scan loop: advances only while the hero is on screen; reduced motion shows a static, fully
  // revealed frame and switches pages only on click.
  useEffect(() => {
    if (reducedMotion()) return;
    const el = frame.current;
    if (!el) return;
    let raf = 0;
    let last = 0;
    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    io.observe(el);
    setRunning(true);
    const tick = (now: number) => {
      const dt = last ? Math.min(now - last, 100) : 0;
      last = now;
      if (visible) {
        clock.current += dt;
        if (clock.current >= CYCLE) {
          clock.current -= CYCLE;
          setIdx((i) => (i + 1) % SLIDES.length);
        }
        const t = clock.current;
        setProgress(t / CYCLE);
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

  const pick = (i: number) => {
    clock.current = 0;
    setIdx(i);
    if (!reducedMotion()) {
      setScan(0);
      setReveal(1);
      setProgress(0);
    }
  };

  const scanY = scan * H;
  const rewinding = reveal < 1;
  const scanning = running && scan < 1;
  const shown = slide.markers.filter((m) => !rewinding && scanY >= m.rect.y + Math.min(m.rect.h, 40));
  const status = scanning ? `SCANNING ${String(Math.round(scan * 100)).padStart(2, "0")}%` : `${slide.score}/100 · ${slide.issues} ISSUES`;

  return (
    <figure className="relative isolate mb-32">
      {/* Page tabs: which saved result is on screen; click to jump */}
      <div className="mb-3 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Saved results shown in the preview">
        {SLIDES.map((s, i) => (
          <button
            key={s.host}
            type="button"
            role="tab"
            aria-selected={i === idx}
            onClick={() => pick(i)}
            className={`relative overflow-hidden rounded-md border px-3 py-1.5 font-mono text-[11px] transition ${
              i === idx ? "border-signal/40 bg-signal/[0.06] text-zinc-100" : "border-white/10 text-zinc-500 hover:border-white/20 hover:text-zinc-300"
            }`}
          >
            {s.host} <span className={i === idx ? "text-signal" : "text-zinc-600"}>{s.score}</span>
            {i === idx && running && <span className="absolute bottom-0 left-0 h-px bg-signal" style={{ width: `${progress * 100}%` }} />}
          </button>
        ))}
      </div>

      <div ref={frame} className="relative overflow-hidden rounded-xl border border-white/10 bg-black shadow-[0_40px_120px_-40px_rgba(205,250,80,0.25)]">
        {/* Window bar */}
        <div className="flex items-center gap-3 border-b border-white/10 bg-panel px-4 py-2.5 font-mono text-[11px] text-zinc-500">
          <div className="flex gap-1.5">
            <span className="h-2 w-2 rounded-full bg-white/15" />
            <span className="h-2 w-2 rounded-full bg-white/15" />
            <span className="h-2 w-2 rounded-full bg-white/15" />
          </div>
          <span className="min-w-0 truncate text-zinc-400">{slide.host}</span>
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
            key={slide.image}
            src={slide.image}
            alt={`The first screen of ${slide.host} as rendered by the analyzer, with two findings marked`}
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

          {slide.markers.map((m) => {
            const on = shown.includes(m);
            return (
              <div key={`${idx}-${m.n}`} className={`pointer-events-none absolute transition-opacity duration-500 ${on ? "opacity-100" : "opacity-0"}`} style={{ inset: 0 }}>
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
                  style={{ left: pct(m.label.left, W), top: pct(m.label.top, H) }}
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
