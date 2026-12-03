import { Check, ExternalLink, Link2, RotateCw } from "lucide-react";
import { useState } from "react";
import type { AnalysisResult } from "../../shared/schema";
import IssueList from "./IssueList";
import Lightbox from "./Lightbox";
import { BandPill, CriteriaBreakdown, MiniBreakdown, ScoreDial } from "./ScoreCard";
import Screenshot from "./Screenshot";

export default function Results({ result, onRefresh }: { result: AnalysisResult; onRefresh: () => void }) {
  const [active, setActive] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [lightbox, setLightbox] = useState<{ open: boolean; n: number | null }>({ open: false, n: null });

  const select = (n: number) => {
    setActive(n);
    document.getElementById(`issue-${n}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const s = result.summary;
  const hasShot = !!result.screenshot;
  const primary = s.primary_cta_text && !s.primary_action.includes(s.primary_cta_text) ? `${s.primary_action} (“${s.primary_cta_text}”)` : s.primary_action;

  return (
    <div className="animate-fade-in space-y-12">
      <ResultBar result={result} onRefresh={onRefresh} />

      {/* Overview */}
      <section className="grid overflow-hidden rounded-xl border border-white/10 bg-panel lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-8 p-6 sm:flex-row sm:p-8">
          <div className="flex flex-col items-start gap-3">
            <ScoreDial score={result.score} />
            <BandPill result={result} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-balance break-words font-display text-2xl font-semibold tracking-[-0.025em] text-white sm:text-[28px] sm:leading-tight">
              {result.page.title || result.final_url}
            </h1>
            <p className="mt-3 text-pretty leading-relaxed text-zinc-400">{s.offer}</p>
            <dl className="mt-6 grid gap-5 border-t border-white/[0.06] pt-5 text-sm sm:grid-cols-3">
              <Fact label="Page type" value={s.page_type} />
              <Fact label="Audience" value={s.audience} />
              <Fact label="Primary action" value={primary} />
            </dl>
            {s.key_points.length > 0 && (
              <ul className="mt-5 space-y-1.5 text-sm text-zinc-400">
                {s.key_points.map((k) => (
                  <li key={k} className="flex gap-2.5">
                    <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-zinc-600" />
                    <span>{k}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="border-t border-white/10 bg-black/30 p-6 sm:p-8 lg:border-l lg:border-t-0">
          <h2 className="mb-5 font-mono text-[10px] uppercase tracking-widest text-zinc-600">By criterion</h2>
          <MiniBreakdown result={result} />
        </div>
      </section>

      {(result.warnings.length > 0 || result.cached) && (
        <div className="space-y-2">
          {result.cached && (
            <Notice label="CACHED" tone="neutral">
              Showing a result from the last 10 minutes.{" "}
              <button onClick={onRefresh} className="text-white underline underline-offset-2 hover:text-signal">
                Re-analyze now
              </button>
            </Notice>
          )}
          {result.warnings.map((w) => (
            <Notice key={w} label="NOTE" tone="warn">
              {w}
            </Notice>
          ))}
        </div>
      )}

      {/* Issues + page viewer */}
      <section>
        <div className="mb-5">
          <p className="font-mono text-xs uppercase tracking-widest text-zinc-600">Findings</p>
          <h2 className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-white">What to fix first</h2>
          <p className="mt-1 text-sm text-zinc-500">
            {result.issues.length} issues, each pinned to a quoted element on the page.
            {hasShot && " Hover one to spotlight it on the screenshot."}
          </p>
        </div>
        <div className={`grid items-start gap-6 ${hasShot ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : "max-w-3xl"}`}>
          <IssueList
            result={result}
            active={active}
            onSelect={select}
            onHover={setHover}
            onExpand={(n) => {
              setActive(n);
              setLightbox({ open: true, n });
            }}
          />
          {hasShot && (
            <div className="order-first lg:sticky lg:top-20 lg:order-none">
              <Screenshot result={result} highlight={hover ?? active} onSelect={select} onExpand={(n) => setLightbox({ open: true, n })} />
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-12 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <CriteriaBreakdown result={result} />
        <PageFacts result={result} />
      </section>

      {lightbox.open && hasShot && (
        <Lightbox
          result={result}
          current={lightbox.n}
          onChange={(n) => {
            setLightbox({ open: true, n });
            if (n !== null) setActive(n);
          }}
          onClose={() => setLightbox({ open: false, n: null })}
        />
      )}
    </div>
  );
}

function ResultBar({ result, onRefresh }: { result: AnalysisResult; onRefresh: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/?id=${result.id}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable: ignore */
    }
  };
  const host = (() => {
    try {
      return new URL(result.final_url).host;
    } catch {
      return result.final_url;
    }
  })();
  const date = new Date(result.created_at);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
      <div className="flex min-w-0 items-center gap-2 text-zinc-500">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-signal" />
        <a href={result.final_url} target="_blank" rel="noreferrer" className="truncate text-zinc-200 hover:text-white hover:underline">
          {host}
        </a>
        <span className="hidden shrink-0 sm:inline">
          · {result.render_mode === "browser" ? (result.visual ? "browser + vision" : "browser") : "raw html"} ·{" "}
          {date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <BarButton onClick={copy} icon={copied ? Check : Link2}>
          {copied ? "Copied" : "Copy link"}
        </BarButton>
        <BarButton href={result.final_url} icon={ExternalLink}>
          Open page
        </BarButton>
        <BarButton onClick={onRefresh} icon={RotateCw}>
          Re-analyze
        </BarButton>
      </div>
    </div>
  );
}

function BarButton({
  onClick,
  href,
  icon: Icon,
  children,
}: {
  onClick?: () => void;
  href?: string;
  icon: typeof Check;
  children: React.ReactNode;
}) {
  const cls =
    "inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1.5 font-sans text-xs font-medium text-zinc-300 transition hover:border-white/25 hover:text-white";
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      <Icon className="h-3.5 w-3.5" />
      {children}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      <Icon className="h-3.5 w-3.5" />
      {children}
    </button>
  );
}

function Notice({ label, tone, children }: { label: string; tone: "warn" | "neutral"; children: React.ReactNode }) {
  return (
    <div
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${
        tone === "warn" ? "border-amber-400/20 bg-amber-400/[0.05] text-amber-100/90" : "border-white/10 bg-panel text-zinc-400"
      }`}
    >
      <span className={`mt-0.5 shrink-0 font-mono text-[10px] tracking-wider ${tone === "warn" ? "text-amber-300" : "text-zinc-500"}`}>{label}</span>
      <div>{children}</div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-[10px] uppercase tracking-wider text-zinc-600">{label}</dt>
      <dd className="mt-1.5 text-zinc-200">{value}</dd>
    </div>
  );
}

function PageFacts({ result }: { result: AnalysisResult }) {
  const p = result.page;
  const v = result.visual;
  const rows: [string, string][] = [
    ["Readable words", p.word_count.toLocaleString()],
    ["H1 headline", p.h1[0] ?? "none"],
    ["Calls to action", `${p.cta_count}${p.cta_above_fold !== null ? ` (${p.cta_above_fold} on first screen)` : ""}`],
    ["Forms", p.form_count ? `${p.form_count} (largest: ${p.max_form_fields} field${p.max_form_fields === 1 ? "" : "s"})` : "none"],
    ["Navigation links", String(p.nav_links)],
    ["Images without alt", `${p.images_missing_alt} of ${p.images}`],
    ["Analyzed with", result.render_mode === "browser" ? (v ? "Browser + vision" : "Browser") : "Raw HTML only"],
  ];
  return (
    <section className="space-y-10">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-zinc-600">Measured</p>
        <h2 className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-white">Counted by code</h2>
        <p className="mt-2 text-sm text-zinc-500">Deterministic facts, not model output.</p>
        <dl className="mt-6 divide-y divide-white/[0.06] rounded-xl border border-white/10 bg-panel px-4 text-sm">
          {rows.map(([k, val]) => (
            <div key={k} className="flex justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-zinc-500">{k}</dt>
              <dd className="min-w-0 text-right font-mono text-xs leading-5 text-zinc-200">{val}</dd>
            </div>
          ))}
        </dl>
      </div>
      {v && v.observations.length > 0 && (
        <div>
          <h3 className="font-mono text-[10px] uppercase tracking-widest text-zinc-600">First-screen visual notes</h3>
          <ul className="mt-4 space-y-3 text-sm">
            {v.observations.map((o, i) => (
              <li key={i} className="flex gap-3">
                <span
                  className={`mt-0.5 w-3 shrink-0 font-mono text-xs ${o.assessment === "positive" ? "text-signal" : o.assessment === "negative" ? "text-rose-400" : "text-zinc-600"}`}
                >
                  {o.assessment === "positive" ? "+" : o.assessment === "negative" ? "−" : "·"}
                </span>
                <span className="leading-relaxed text-zinc-400">{o.detail}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
