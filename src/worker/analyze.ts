import {
  LlmAnalysisSchema,
  VisionSchema,
  type AnalysisResult,
  type Issue,
  type LlmAnalysis,
  type ProgressStep,
  type VisualObservations,
} from "../shared/schema";
import { AnalysisError } from "./errors";
import { extractPage, type PageModel } from "./extract";
import { fetchStatic } from "./fetchStatic";
import { assertAnalyzable } from "./gate";
import { verifyIssues, type VerifiedIssue } from "./grounding";
import { chatJson, parseJsonLoose, visionJson, type ChatMessage } from "./llm";
import {
  ANALYSIS_SYSTEM_PROMPT,
  PROMPT_VERSION,
  VISION_SYSTEM_PROMPT,
  buildAnalysisUserPrompt,
  buildRetryPrompt,
  buildVisionUserText,
} from "./prompts";
import { analysisJsonSchema } from "./outputSchema";
import { renderWithBrowser, VIEWPORT, type RenderedPage } from "./render";
import { computeScore, medianCriteria } from "./scoring";

export type ProgressFn = (step: ProgressStep, message: string) => void;

export interface AnalyzeOutput {
  result: AnalysisResult;
  screenshotBase64: string | null;
}

const MIN_ISSUES = 3;
const MAX_ISSUES = 5;

export async function analyzeUrl(env: Env, analysisId: string, url: URL, progress: ProgressFn): Promise<AnalyzeOutput> {
  const warnings: string[] = [];

  // 1. Load the page: real browser first (handles JS-built pages, gives positions + screenshot),
  //    plain HTTP fetch as a fallback.
  progress("rendering", "Opening the page in a headless browser…");
  let rendered: RenderedPage | null = null;
  let html: string;
  let finalUrl: string;
  try {
    rendered = await renderWithBrowser(env, url);
    html = rendered.html;
    finalUrl = rendered.finalUrl;
  } catch (browserErr) {
    console.warn("browser render failed, falling back to static fetch", browserErr);
    progress("fetching", "Browser unavailable, fetching the HTML directly…");
    try {
      const page = await fetchStatic(url);
      html = page.html;
      finalUrl = page.finalUrl;
      warnings.push("The headless browser couldn't load this page, so it was analyzed from its raw HTML: no screenshot or visual analysis.");
    } catch (staticErr) {
      // Browser infrastructure problem (quota, capacity) + a site that blocks plain HTTP clients.
      if (!(browserErr instanceof AnalysisError) && staticErr instanceof AnalysisError && staticErr.code === "blocked") {
        throw new AnalysisError(
          "blocked",
          "This site blocks simple automated requests, and our headless browser is temporarily unavailable (capacity limit). Please try again later.",
          String(browserErr).slice(0, 200),
        );
      }
      // Prefer the more specific explanation.
      if (staticErr instanceof AnalysisError && staticErr.code !== "unreachable") throw staticErr;
      if (browserErr instanceof AnalysisError) throw browserErr;
      throw staticErr;
    }
  }

  // 2. Extract a structured page model and refuse early if there isn't enough to analyze.
  progress("extracting", "Reading the page structure…");
  const model = extractPage(html, { requestedUrl: url.toString(), finalUrl, renderMode: rendered ? "browser" : "static" });
  assertAnalyzable(model);

  // 3. Visual pass on the above-the-fold screenshot (optional feature; failure is non-fatal).
  let visual: VisualObservations | null = null;
  if (rendered) {
    progress("visual", "Looking at the first screen…");
    visual = await runVisionPass(env, analysisId, model, rendered.viewportJpegBase64);
    if (!visual) warnings.push("The visual analysis step failed or timed out, so this result has no visual notes and the score excludes visual hierarchy.");
  }

  // 4. Main analysis + validation + grounding (with one corrective retry).
  progress("analyzing", `Analyzing copy, offer, CTA and trust signals (${SAMPLES} independent passes)…`);
  const { analysis, issues, sampleScores, verificationNote } = await runAnalysis(env, analysisId, model, visual, progress);
  if (verificationNote) warnings.push(verificationNote);

  // 5. Score (computed in code from the per-criterion scores).
  const { score, band, items } = computeScore(analysis.criteria, visual !== null);

  const result: AnalysisResult = {
    status: "ok",
    id: analysisId,
    url: url.toString(),
    final_url: finalUrl,
    created_at: new Date().toISOString(),
    cached: false,
    render_mode: model.renderMode,
    score,
    band,
    score_samples: sampleScores,
    criteria: items,
    summary: analysis.summary,
    issues: issues.map(
      (v, i): Issue => ({
        n: i + 1,
        title: v.title,
        severity: v.severity,
        criterion: v.criterion,
        element_id: v.element_id,
        quote: v.quote,
        why_it_matters: v.why_it_matters,
        fix: v.fix,
        example_rewrite: v.example_rewrite ?? null,
        source: v.source,
        element_kind: v.element.kind,
        element_text: v.element.text.slice(0, 300),
        rect: v.element.rect,
        above_fold: v.element.aboveFold,
      }),
    ),
    visual,
    screenshot: rendered
      ? { data_url: "", width: VIEWPORT.width, height: rendered.fullHeight } // data_url filled by the caller
      : null,
    page: model.stats,
    warnings,
  };
  return { result, screenshotBase64: rendered?.fullJpegBase64 ?? null };
}

async function runVisionPass(
  env: Env,
  analysisId: string,
  model: PageModel,
  jpegBase64: string,
): Promise<VisualObservations | null> {
  const messages: ChatMessage[] = [
    { role: "system", content: VISION_SYSTEM_PROMPT },
    {
      role: "user",
      content: [
        { type: "text", text: buildVisionUserText(model) },
        { type: "image_url", image_url: { url: `data:image/jpeg;base64,${jpegBase64}` } },
      ],
    },
  ];
  try {
    const res = await visionJson(env, { analysisId, purpose: "visual", promptVersion: PROMPT_VERSION }, messages);
    const parsed = VisionSchema.safeParse(parseJsonLoose(res.text));
    if (!parsed.success) {
      console.warn("vision output failed validation", parsed.error.message);
      return null;
    }
    return parsed.data;
  } catch (err) {
    console.warn("vision pass failed", err);
    return null;
  }
}

type OkAnalysis = Extract<LlmAnalysis, { status: "ok" }>;

/**
 * Number of independent analyses run in parallel. Small wording changes on a page (a live counter, a
 * rotating greeting, a paraphrased visual note) moved single-run scores by ±7 points, so the score uses
 * the per-criterion median of several samples. Runs in parallel, so latency barely changes.
 */
const SAMPLES = 3;
const SAMPLE_TEMPERATURE = 0.6;

interface Sample {
  text: string;
  analysis: LlmAnalysis | null;
  verified: VerifiedIssue[];
  problems: string[];
}

function evaluateSample(text: string, model: PageModel): Sample {
  const problems: string[] = [];
  let analysis: LlmAnalysis | null = null;
  try {
    const parsed = LlmAnalysisSchema.safeParse(parseJsonLoose(text));
    if (parsed.success) analysis = parsed.data;
    else
      problems.push(
        `The JSON did not match the required shape: ${parsed.error.issues
          .slice(0, 5)
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; ")}`,
      );
  } catch (err) {
    problems.push(`The output was not valid JSON (${err instanceof Error ? err.message : String(err)}).`);
  }
  let verified: VerifiedIssue[] = [];
  if (analysis?.status === "ok") {
    const g = verifyIssues(analysis.issues, model);
    verified = g.verified.slice(0, MAX_ISSUES);
    problems.push(...g.problems);
    if (verified.length < MIN_ISSUES) problems.push(`Only ${verified.length} issue(s) could be verified; return between ${MIN_ISSUES} and ${MAX_ISSUES} issues.`);
  }
  return { text, analysis, verified, problems };
}

async function runAnalysis(
  env: Env,
  analysisId: string,
  model: PageModel,
  visual: VisualObservations | null,
  progress: ProgressFn,
): Promise<{ analysis: OkAnalysis; issues: VerifiedIssue[]; sampleScores: number[]; verificationNote: string | null }> {
  const hasVisual = visual !== null;
  const messages: ChatMessage[] = [
    { role: "system", content: ANALYSIS_SYSTEM_PROMPT },
    { role: "user", content: buildAnalysisUserPrompt(model, visual) },
  ];
  const call = async (purpose: "analysis" | "analysis_retry", msgs: ChatMessage[]): Promise<Sample | null> => {
    try {
      const res = await chatJson(env, { analysisId, purpose, promptVersion: PROMPT_VERSION }, msgs, {
        jsonSchema: analysisJsonSchema(hasVisual),
        // Independent samples need sampling diversity; at temperature 0 the passes were near-identical.
        temperature: SAMPLE_TEMPERATURE,
        maxTokens: 5000,
      });
      return evaluateSample(res.text, model);
    } catch {
      return null; // already logged in llm_calls
    }
  };

  const samples = (await Promise.all(Array.from({ length: SAMPLES }, () => call("analysis", messages)))).filter(
    (s): s is Sample => s !== null,
  );
  if (!samples.length) {
    throw new AnalysisError("llm_error", "The AI model didn't respond. Please try again in a moment.");
  }

  const insufficient = samples.filter((s) => s.analysis?.status === "insufficient_content");
  const oks = samples.filter((s) => s.analysis?.status === "ok");
  if (insufficient.length > oks.length) {
    const reason = (insufficient[0].analysis as { reason: string }).reason;
    throw new AnalysisError("insufficient_content", `The analyzer judged this page unsuitable for analysis: ${reason}`);
  }

  let usable = oks.filter((s) => s.verified.length >= MIN_ISSUES);
  if (!usable.length) {
    // No sample produced enough verifiable issues: ask once for a correction, quoting the problems.
    progress("verifying", "Some findings didn't match the page; asking the model to correct them…");
    const base = [...samples].sort((a, b) => b.verified.length - a.verified.length)[0];
    const retry = await call("analysis_retry", [
      ...messages,
      { role: "assistant", content: base.text },
      { role: "user", content: buildRetryPrompt(base.problems, hasVisual) },
    ]);
    if (retry?.analysis?.status === "ok") oks.push(retry);
    const candidates = oks.filter((s) => s.verified.length > 0).sort((a, b) => b.verified.length - a.verified.length);
    if (!candidates.length) {
      throw new AnalysisError(
        "llm_error",
        "The AI analysis couldn't be verified against the page content, so we're not showing it. Please try again.",
      );
    }
    usable = [candidates[0]];
  }

  const okAnalyses = oks.map((s) => s.analysis as OkAnalysis);
  const criteria = medianCriteria(okAnalyses);
  const sampleScores = okAnalyses.map((a) => computeScore(a.criteria, hasVisual).score);
  const median = computeScore(criteria, hasVisual).score;

  // Issues come from one coherent sample: the usable one whose own score is closest to the median.
  const chosen = [...usable].sort((a, b) => {
    const da = Math.abs(computeScore((a.analysis as OkAnalysis).criteria, hasVisual).score - median);
    const db = Math.abs(computeScore((b.analysis as OkAnalysis).criteria, hasVisual).score - median);
    return da - db || b.verified.length - a.verified.length;
  })[0];

  const note =
    chosen.verified.length < MIN_ISSUES
      ? `Only ${chosen.verified.length} issue(s) could be verified against the page text; unverifiable findings were discarded rather than shown.`
      : null;
  return {
    analysis: { ...(chosen.analysis as OkAnalysis), criteria },
    issues: chosen.verified,
    sampleScores,
    verificationNote: note,
  };
}
