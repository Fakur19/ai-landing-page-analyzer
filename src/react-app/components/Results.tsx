import { Check, Clock, ExternalLink, Globe, Info, Link2, MinusCircle, PlusCircle, RotateCw, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { AnalysisResult } from "../../shared/schema";
import IssueList from "./IssueList";
import Lightbox from "./Lightbox";
import { BandPill, CriteriaBreakdown, MiniBreakdown, ScoreRing, tone } from "./ScoreCard";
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

  return (
    <div className="animate-fade-in space-y-10">
      <ResultBar result={result} onRefresh={onRefresh} />

      {/* Overview */}
      <section className="grid gap-8 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8 lg:grid-cols-[auto_minmax(0,1fr)_260px]">
        <div className="flex flex-row items-center gap-5 lg:flex-col lg:items-start">
          <ScoreRing score={result.score} />
          <div className="lg:hidden">
            <BandPill result={result} />
          </div>
        </div>

        <div className="min-w-0">
          <div className="hidden lg:block">
            <BandPill result={result} />
          </div>
          <h1 className="mt-3 text-balance break-words text-2xl font-semibold tracking-tight text-zinc-950">
            {result.page.title || result.final_url}
          </h1>
          <p className="mt-3 text-pretty leading-relaxed text-zinc-600">{s.offer}</p>
          <dl className="mt-6 grid gap-5 border-t border-zinc-100 pt-5 text-sm sm:grid-cols-3">
            <Fact label="Page type" value={s.page_type} />
            <Fact label="Audience" value={s.audience} />
            <Fact label="Primary action" value={s.primary_cta_text && !s.primary_action.includes(s.primary_cta_text) ? `${s.primary_action} (“${s.primary_cta_text}”)` : s.primary_action} />
          </dl>
          {s.key_points.length > 0 && (
            <ul className="mt-5 space-y-1.5 text-sm text-zinc-600">
              {s.key_points.map((k) => (
                <li key={k} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                  <span>{k}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-zinc-100 pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-zinc-400">Score by criterion</h2>
          <MiniBreakdown result={result} />
        </div>
      </section>

      {(result.warnings.length > 0 || result.cached) && (
        <div className="space-y-2">
          {result.cached && (
            <Notice icon={Clock} tone="neutral">
              Showing a result from the last 10 minutes.{" "}
              <button onClick={onRefresh} className="font-medium text-zinc-900 underline underline-offset-2">
                Re-analyze now
              </button>
            </Notice>
          )}
          {result.warnings.map((w) => (
            <Notice key={w} icon={TriangleAlert} tone="warn">
              {w}
            </Notice>
          ))}
        </div>
      )}

      {/* Issues + page viewer */}
      <section>
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">What to fix first</h2>
            <p className="mt-0.5 text-sm text-zinc-500">
              {result.issues.length} issues, each tied to a quoted element on the page.
              {hasShot && " Hover or click one to see it on the screenshot."}
            </p>
          </div>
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

      <section className="grid gap-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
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
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3 text-sm">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white">
          <Globe className="h-3.5 w-3.5 text-zinc-400" />
        </span>
        <a href={result.final_url} target="_blank" rel="noreferrer" className="truncate font-medium text-zinc-900 hover:underline">
          {host}
        </a>
        <span className={`shrink-0 tabular-nums font-semibold ${tone(result.score).text}`}>{result.score}</span>
        <span className="hidden shrink-0 text-zinc-400 sm:inline">
          · {result.render_mode === "browser" ? "Browser render" : "Raw HTML"} · {date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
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
    "inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-zinc-300 hover:text-zinc-950";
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

function Notice({ icon: Icon, tone, children }: { icon: typeof Info; tone: "warn" | "neutral"; children: React.ReactNode }) {
  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
        tone === "warn" ? "border-amber-200/70 bg-amber-50/60 text-amber-900" : "border-zinc-200 bg-white text-zinc-600"
      }`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone === "warn" ? "text-amber-500" : "text-zinc-400"}`} />
      <div>{children}</div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-400">{label}</dt>
      <dd className="mt-1 text-zinc-800">{value}</dd>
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
    ["Images without alt text", `${p.images_missing_alt} of ${p.images}`],
    ["Analyzed with", result.render_mode === "browser" ? (v ? "Headless browser + vision" : "Headless browser") : "Raw HTML only"],
  ];
  return (
    <section className="space-y-8">
      <div>
        <h2 className="text-base font-semibold tracking-tight">Measured on the page</h2>
        <p className="mt-1 text-sm text-zinc-500">Counted by code, not by the AI.</p>
        <dl className="mt-5 divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white px-4 text-sm">
          {rows.map(([k, val]) => (
            <div key={k} className="flex justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-zinc-500">{k}</dt>
              <dd className="min-w-0 text-right font-medium text-zinc-800">{val}</dd>
            </div>
          ))}
        </dl>
      </div>
      {v && v.observations.length > 0 && (
        <div>
          <h2 className="text-base font-semibold tracking-tight">First-screen visual notes</h2>
          <p className="mt-1 text-sm text-zinc-500">From the vision pass on the 1280×800 screenshot. Treated as hints.</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            {v.observations.map((o, i) => {
              const Icon = o.assessment === "positive" ? PlusCircle : o.assessment === "negative" ? MinusCircle : Info;
              const color = o.assessment === "positive" ? "text-emerald-500" : o.assessment === "negative" ? "text-rose-500" : "text-zinc-400";
              return (
                <li key={i} className="flex gap-2.5">
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${color}`} />
                  <span className="leading-relaxed text-zinc-700">{o.detail}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
