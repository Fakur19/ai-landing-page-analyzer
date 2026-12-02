import { CRITERIA, type CriterionResult, type LlmAnalysis } from "../shared/schema";

type OkAnalysis = Extract<LlmAnalysis, { status: "ok" }>;

export type Band = "Strong" | "Good" | "Needs work" | "Weak";

export function bandFor(score: number): Band {
  if (score >= 85) return "Strong";
  if (score >= 70) return "Good";
  if (score >= 50) return "Needs work";
  return "Weak";
}

/**
 * Overall score = weighted average of the per-criterion scores (0–10) scaled to 0–100.
 * The LLM never outputs the overall number itself; it only scores each criterion against
 * written anchors. Visual hierarchy is only counted when a screenshot was analyzed; otherwise
 * its weight is redistributed proportionally over the other criteria.
 */
export function computeScore(
  criteria: OkAnalysis["criteria"],
  hasVisual: boolean,
): { score: number; band: Band; items: CriterionResult[] } {
  const used = CRITERIA.filter((c) => {
    if (!("requiresScreenshot" in c)) return true;
    return hasVisual && criteria.visual_hierarchy != null;
  });
  const totalWeight = used.reduce((n, c) => n + c.weight, 0);

  const items: CriterionResult[] = used.map((c) => {
    const r = criteria[c.key]!;
    return {
      key: c.key,
      label: c.label,
      question: c.question,
      weight: Math.round((c.weight / totalWeight) * 1000) / 10,
      score: Math.max(0, Math.min(10, r.score)),
      evidence: r.evidence,
    };
  });

  const weighted = used.reduce((n, c, i) => n + c.weight * items[i].score, 0);
  const score = Math.round((weighted / (totalWeight * 10)) * 100);
  return { score, band: bandFor(score), items };
}

/** Per-criterion median across samples; the evidence sentence comes from the sample that gave the median score. */
export function medianCriteria(analyses: OkAnalysis[]): OkAnalysis["criteria"] {
  const pick = (key: keyof OkAnalysis["criteria"]) => {
    const values = analyses.map((a) => a.criteria[key]).filter((v): v is { score: number; evidence: string } => v != null);
    if (!values.length) return null;
    values.sort((a, b) => a.score - b.score);
    return values[Math.floor((values.length - 1) / 2)];
  };
  return {
    value_proposition: pick("value_proposition")!,
    cta: pick("cta")!,
    trust: pick("trust")!,
    copy_specificity: pick("copy_specificity")!,
    friction: pick("friction")!,
    visual_hierarchy: pick("visual_hierarchy"),
  };
}
