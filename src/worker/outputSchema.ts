/**
 * JSON Schema for the main analysis, sent as `response_format: json_schema` (strict) so the model is
 * constrained to the exact shape. Built per request: `visual_hierarchy` is only requested when a
 * screenshot was analyzed. The result is still validated with zod (shared/schema.ts) afterwards.
 */

const str = { type: "string" };
const strOrNull = { type: ["string", "null"] };

const criterion = {
  type: "object",
  properties: {
    score: { type: "integer", description: "0-10, using the rubric anchors" },
    evidence: { type: "string", description: "one sentence citing what on the page justifies the score" },
  },
  required: ["score", "evidence"],
  additionalProperties: false,
};

export function analysisJsonSchema(hasVisual: boolean) {
  const criteriaKeys = ["value_proposition", "cta", "trust", "copy_specificity", "friction", ...(hasVisual ? ["visual_hierarchy"] : [])];
  return {
    name: "landing_page_analysis",
    strict: true,
    schema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["ok", "insufficient_content"] },
        reason: { ...strOrNull, description: "only when status is insufficient_content" },
        summary: {
          type: "object",
          properties: {
            page_type: str,
            offer: str,
            audience: str,
            primary_action: str,
            primary_cta_text: strOrNull,
            key_points: { type: "array", items: str },
          },
          required: ["page_type", "offer", "audience", "primary_action", "primary_cta_text", "key_points"],
          additionalProperties: false,
        },
        criteria: {
          type: "object",
          properties: Object.fromEntries(criteriaKeys.map((k) => [k, criterion])),
          required: criteriaKeys,
          additionalProperties: false,
        },
        issues: {
          type: "array",
          items: {
            type: "object",
            properties: {
              title: str,
              severity: { type: "string", enum: ["high", "medium", "low"] },
              criterion: { type: "string", enum: criteriaKeys },
              element_id: { type: "string", description: "ID from the extraction, e.g. E12" },
              quote: { type: "string", description: "exact substring of that element's text" },
              why_it_matters: str,
              fix: str,
              example_rewrite: strOrNull,
              source: { type: "string", enum: hasVisual ? ["content", "visual"] : ["content"] },
            },
            required: ["title", "severity", "criterion", "element_id", "quote", "why_it_matters", "fix", "example_rewrite", "source"],
            additionalProperties: false,
          },
        },
      },
      required: ["status", "reason", "summary", "criteria", "issues"],
      additionalProperties: false,
    },
  };
}
