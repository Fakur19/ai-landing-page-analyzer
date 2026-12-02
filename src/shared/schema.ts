import { z } from "zod";

/**
 * Scoring rubric. The LLM scores each criterion 0–10 against written anchors;
 * the overall score is computed in code as a weighted average (see worker/scoring.ts).
 */
export const CRITERIA = [
  {
    key: "value_proposition",
    label: "Clarity of offer",
    weight: 25,
    question: "Within the first screen, can a visitor tell what is offered, for whom, and why it is worth it?",
  },
  {
    key: "cta",
    label: "Call to action",
    weight: 20,
    question: "Is there one obvious, action-oriented next step that is visible early and repeated where needed?",
  },
  {
    key: "trust",
    label: "Trust & proof",
    weight: 15,
    question: "Does the page back its claims with concrete proof (testimonials, logos, numbers, guarantees)?",
  },
  {
    key: "copy_specificity",
    label: "Specific, benefit-led copy",
    weight: 15,
    question: "Is the copy specific and outcome-focused, and does it answer likely objections?",
  },
  {
    key: "friction",
    label: "Low friction & focus",
    weight: 15,
    question: "Is taking the action easy (short forms, few competing exits, clear next step)?",
  },
  {
    key: "visual_hierarchy",
    label: "Visual hierarchy",
    weight: 10,
    question: "Does the first screen visually lead the eye to the headline and the primary CTA?",
    requiresScreenshot: true,
  },
] as const;

export type CriterionKey = (typeof CRITERIA)[number]["key"];
export const CRITERION_KEYS = CRITERIA.map((c) => c.key) as [CriterionKey, ...CriterionKey[]];

// ---------- LLM output (validated before use) ----------

const score010 = z.coerce.number().min(0).max(10).transform((n) => Math.round(n));

export const LlmIssueSchema = z.object({
  title: z.string().min(3),
  severity: z.enum(["high", "medium", "low"]).catch("medium"),
  criterion: z.enum(CRITERION_KEYS).catch("copy_specificity"),
  element_id: z.string().min(2),
  quote: z.string().min(1),
  why_it_matters: z.string().min(10),
  fix: z.string().min(10),
  example_rewrite: z.string().nullish(),
  source: z.enum(["content", "visual"]).catch("content"),
});
export type LlmIssue = z.infer<typeof LlmIssueSchema>;

export const LlmSummarySchema = z.object({
  page_type: z.string(),
  offer: z.string(),
  audience: z.string(),
  primary_action: z.string(),
  primary_cta_text: z.string().nullish(),
  key_points: z.array(z.string()).default([]).transform((a) => a.slice(0, 5)), // cosmetic: trim, don't reject
});
export type PageSummary = z.infer<typeof LlmSummarySchema>;

const CriterionResultSchema = z.object({ score: score010, evidence: z.string() });

export const LlmAnalysisSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("insufficient_content"),
    reason: z.string(),
  }),
  z.object({
    status: z.literal("ok"),
    summary: LlmSummarySchema,
    criteria: z.object({
      value_proposition: CriterionResultSchema,
      cta: CriterionResultSchema,
      trust: CriterionResultSchema,
      copy_specificity: CriterionResultSchema,
      friction: CriterionResultSchema,
      visual_hierarchy: CriterionResultSchema.nullish(),
    }),
    issues: z.array(LlmIssueSchema).min(1), // extra issues are trimmed after grounding
  }),
]);
export type LlmAnalysis = z.infer<typeof LlmAnalysisSchema>;

export const VisionSchema = z.object({
  headline_text: z.string().nullish(),
  primary_cta_text: z.string().nullish(),
  primary_cta_visible: z.coerce.boolean().catch(false),
  hero_visual: z.string().nullish(),
  observations: z
    .array(
      z.object({
        aspect: z.string(),
        assessment: z.enum(["positive", "negative", "neutral"]).catch("neutral"),
        detail: z.string(),
        element_text: z.string().nullish(),
      }),
    )
    .default([])
    .transform((a) => a.slice(0, 8)),
});
export type VisualObservations = z.infer<typeof VisionSchema>;

// ---------- API contract ----------

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CriterionResult {
  key: CriterionKey;
  label: string;
  question: string;
  weight: number; // effective weight used (re-normalised when a criterion is unavailable)
  score: number; // 0-10
  evidence: string;
}

export interface Issue extends LlmIssue {
  n: number;
  element_kind: string;
  element_text: string;
  rect: Rect | null;
  above_fold: boolean | null;
}

export interface PageStats {
  title: string;
  word_count: number;
  h1: string[];
  cta_count: number;
  cta_above_fold: number | null;
  form_count: number;
  max_form_fields: number;
  nav_links: number;
  images: number;
  images_missing_alt: number;
  has_meta_description: boolean;
}

export interface AnalysisResult {
  status: "ok";
  id: string;
  url: string;
  final_url: string;
  created_at: string;
  cached: boolean;
  render_mode: "browser" | "static";
  score: number;
  band: "Strong" | "Good" | "Needs work" | "Weak";
  /** Overall score of each independent LLM pass; the reported score uses per-criterion medians. */
  score_samples: number[];
  criteria: CriterionResult[];
  summary: PageSummary;
  issues: Issue[];
  visual: VisualObservations | null;
  screenshot: { data_url: string; width: number; height: number } | null;
  page: PageStats;
  warnings: string[];
}

export type FailureCode =
  | "invalid_url"
  | "unreachable"
  | "http_error"
  | "blocked"
  | "not_html"
  | "insufficient_content"
  | "rate_limited"
  | "llm_error"
  | "internal_error";

export interface AnalysisFailure {
  status: "failed";
  code: FailureCode;
  message: string;
  details?: string;
  id?: string;
}

export type ProgressStep = "fetching" | "rendering" | "extracting" | "visual" | "analyzing" | "verifying";

/** The /api/analyze endpoint streams newline-delimited JSON events of this type. */
export type StreamEvent =
  | { type: "progress"; step: ProgressStep; message: string }
  | { type: "result"; result: AnalysisResult }
  | { type: "error"; error: AnalysisFailure };
