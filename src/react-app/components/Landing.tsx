import { ArrowUpRight } from "lucide-react";
import { EXAMPLES } from "./examples";
import ScanHero from "./ScanHero";
import UrlForm from "./UrlForm";

export default function Landing({ onSubmit, onExample }: { onSubmit: (url: string) => void; onExample: (id: string) => void }) {
  return (
    <>
      <section className="relative">
        <div className="grid-backdrop pointer-events-none absolute inset-x-0 top-0 h-[640px]" />
        <div className="animate-fade-in relative mx-auto max-w-4xl px-4 pt-20 text-center sm:pt-28">
          <h1 className="font-display text-[44px] font-semibold leading-[0.95] tracking-[-0.045em] text-white sm:text-7xl">
            Your landing page,
            <br />
            <span className="text-zinc-500">marked up.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-pretty text-base leading-relaxed text-zinc-400 sm:text-lg">
            Paste a URL. The page is rendered in a real browser, read element by element, and every finding is pinned to the exact
            spot it refers to, with the reason it costs you and a fix.
          </p>
          <div className="mx-auto mt-9 max-w-2xl">
            <UrlForm initialUrl="" busy={false} onSubmit={onSubmit} large />
          </div>
          <p className="mt-4 font-mono text-xs text-zinc-600">
            or open a saved run:{" "}
            {EXAMPLES.map((e, i) => (
              <span key={e.id}>
                {i > 0 && <span className="text-zinc-700"> · </span>}
                <button onClick={() => onExample(e.id)} className="text-zinc-400 underline-offset-4 transition hover:text-signal hover:underline">
                  {e.host}
                </button>
              </span>
            ))}
          </p>
        </div>

        <div className="relative mx-auto mt-16 max-w-6xl px-4 sm:mt-20">
          <ScanHero />
          <p className="text-center font-mono text-[11px] text-zinc-600">
            Real results from saved analyses, each page as the analyzer rendered it, with 2 of the 5 issues it found.
          </p>
        </div>
      </section>

      <Proof />
      <Method />
      <Examples onExample={onExample} />
    </>
  );
}

function SectionHead({ kicker, title, children }: { kicker: string; title: string; children?: React.ReactNode }) {
  return (
    <div>
      <p className="font-mono text-xs uppercase tracking-widest text-zinc-600">{kicker}</p>
      <h2 className="mt-3 font-display text-3xl font-semibold tracking-[-0.03em] text-white sm:text-4xl">{title}</h2>
      {children && <p className="mt-3 max-w-xl text-pretty leading-relaxed text-zinc-400">{children}</p>}
    </div>
  );
}

function Proof() {
  const stats = [
    { value: "0", label: "unverified quotes shown. Each finding quotes the page; a quote that can't be matched to the page text is dropped." },
    { value: "3×", label: "independent passes per run. Each criterion takes the median, so one outlier pass can't swing the score." },
    { value: "6", label: "rubric criteria, weighted in code. The model scores criteria; it never picks the overall number." },
    { value: "100%", label: "of LLM calls logged: full input, raw output, tokens and latency, failures included." },
  ];
  return (
    <section className="mx-auto mt-32 grid max-w-6xl gap-12 px-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <SectionHead kicker="Why trust it" title="Built so you can check its work.">
        An AI review is only useful if you can verify it. So the parts that can be measured are measured in code, and the parts that
        come from the model are tied back to the page.
      </SectionHead>
      <dl className="grid gap-x-10 sm:grid-cols-2">
        {stats.map((s) => (
          <div key={s.value} className="border-t border-white/10 py-6">
            <dt className="font-display text-5xl font-semibold tracking-[-0.04em] text-white">{s.value}</dt>
            <dd className="mt-3 text-sm leading-relaxed text-zinc-500">{s.label}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Timeline of a real run (shopify.com). LLM latencies are from its llm_calls rows; the rest is derived from the 27 s total. */
const TOTAL = 27;
const STEPS: { id: string; name: string; what: string; bars: [number, number][]; llm?: boolean }[] = [
  { id: "01", name: "Render", what: "Headless Chromium at 1280×800: scroll, dismiss cookie walls, measure every element, two screenshots.", bars: [[0, 11.4]] },
  { id: "02", name: "Extract", what: "HTML → numbered elements E1…En with text, kind and position. Iframe and shadow-DOM text included.", bars: [[11.4, 11.8]] },
  { id: "03", name: "Gate", what: "Too little text, a bot wall or a parked domain? Stop here and say so. No tokens spent.", bars: [[11.8, 11.9]] },
  { id: "04", name: "Look", what: "DeepSeek reads the first-screen screenshot: headline, CTA visibility, clutter.", bars: [[11.9, 16.6]], llm: true },
  { id: "05", name: "Judge ×3", what: "Three independent passes score six criteria and write issues, in parallel.", bars: [[16.6, 26.2], [16.6, 26.4], [16.6, 26.8]], llm: true },
  { id: "06", name: "Verify", what: "Every quote is matched against the page text; invented ones are discarded.", bars: [[26.8, 26.9]] },
  { id: "07", name: "Score", what: "Median per criterion, weighted average in code, issues from the median-closest pass.", bars: [[26.9, 27]] },
];

function Method() {
  return (
    <section id="method" className="mx-auto mt-32 max-w-6xl scroll-mt-20 px-4">
      <SectionHead kicker="Method" title="One run, start to finish.">
        Approximate timeline of a real analysis of shopify.com, 27 seconds end to end. Bars in the signal colour are model calls;
        the rest is plain code.
      </SectionHead>

      <div className="mt-10 overflow-hidden rounded-xl border border-white/10 bg-panel">
        <div className="hidden grid-cols-[260px_1fr] border-b border-white/10 font-mono text-[10px] text-zinc-600 md:grid">
          <div className="px-4 py-2">STEP</div>
          <div className="relative py-2">
            {[0, 5, 10, 15, 20, 25].map((t) => (
              <span key={t} className="absolute -translate-x-1/2" style={{ left: `${(t / TOTAL) * 100}%` }}>
                {t}s
              </span>
            ))}
          </div>
        </div>
        <ol className="divide-y divide-white/[0.06]">
          {STEPS.map((s) => (
            <li key={s.id} className="grid gap-3 px-4 py-4 md:grid-cols-[260px_1fr] md:gap-0 md:px-0">
              <div className="md:px-4">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-[11px] text-zinc-600">{s.id}</span>
                  <span className="font-medium text-white">{s.name}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500">{s.what}</p>
              </div>
              <div className="relative flex min-h-6 flex-col justify-center gap-1 md:pr-4">
                {/* grid lines */}
                <div className="pointer-events-none absolute inset-0 hidden md:block">
                  {[5, 10, 15, 20, 25].map((t) => (
                    <span key={t} className="absolute inset-y-0 w-px bg-white/[0.04]" style={{ left: `${(t / TOTAL) * 100}%` }} />
                  ))}
                </div>
                {s.bars.map(([a, b], i) => (
                  <div key={i} className="relative h-2">
                    <div
                      className={`absolute inset-y-0 rounded-sm ${s.llm ? "bg-signal" : "bg-zinc-500"}`}
                      style={{ left: `${(a / TOTAL) * 100}%`, width: `max(3px, ${((b - a) / TOTAL) * 100}%)` }}
                    />
                    {i === s.bars.length - 1 && (
                      <span
                        className={`absolute top-1/2 -translate-y-1/2 font-mono text-[10px] tabular-nums text-zinc-500 ${b / TOTAL > 0.8 ? "-translate-x-full pr-2" : "pl-2"}`}
                        style={{ left: `${((b / TOTAL > 0.8 ? a : b) / TOTAL) * 100}%` }}
                      >
                        {b - a < 1 ? "<1s" : `${(b - a).toFixed(1)}s`}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Examples({ onExample }: { onExample: (id: string) => void }) {
  return (
    <section id="examples" className="mx-auto mt-32 max-w-6xl scroll-mt-20 px-4">
      <SectionHead kicker="Saved runs" title="Three pages, three different problems.">
        Opening a saved run loads it from the database. Nothing is re-analyzed.
      </SectionHead>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {EXAMPLES.map((e) => (
          <button
            key={e.id}
            onClick={() => onExample(e.id)}
            className="group overflow-hidden rounded-xl border border-white/10 bg-panel text-left transition hover:border-white/25"
          >
            <div className="relative aspect-[16/10] overflow-hidden border-b border-white/10 bg-black">
              <img src={e.thumb} alt="" loading="lazy" className="h-full w-full object-cover opacity-80 transition duration-500 group-hover:scale-[1.02] group-hover:opacity-100" />
              <span className="absolute right-3 top-3 rounded-md bg-black/80 px-2 py-1 font-mono text-xs font-semibold tabular-nums text-white backdrop-blur">
                {e.score}
                <span className="text-zinc-500">/100</span>
              </span>
            </div>
            <div className="p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-white">{e.label}</span>
                <ArrowUpRight className="h-4 w-4 text-zinc-600 transition group-hover:text-signal" />
              </div>
              <p className="mt-1 font-mono text-[11px] text-zinc-600">
                {e.host} · {e.mode}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-zinc-400">{e.note}</p>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
