import { describe, expect, it } from "vitest";
import { medianCriteria } from "../src/worker/scoring";

const run = (v: number, vh: number | null) => ({
  status: "ok" as const,
  summary: { page_type: "", offer: "", audience: "", primary_action: "", primary_cta_text: null, key_points: [] },
  issues: [],
  criteria: {
    value_proposition: { score: v, evidence: `vp ${v}` },
    cta: { score: 10 - v, evidence: `cta ${10 - v}` },
    trust: { score: 5, evidence: "t" },
    copy_specificity: { score: 5, evidence: "c" },
    friction: { score: 5, evidence: "f" },
    visual_hierarchy: vh === null ? null : { score: vh, evidence: `vh ${vh}` },
  },
});

describe("medianCriteria", () => {
  it("takes the per-criterion median and keeps the matching evidence", () => {
    const m = medianCriteria([run(4, 2), run(8, 9), run(6, null)]);
    expect(m.value_proposition).toEqual({ score: 6, evidence: "vp 6" });
    expect(m.cta).toEqual({ score: 4, evidence: "cta 4" });
    expect(m.visual_hierarchy).toEqual({ score: 2, evidence: "vh 2" }); // lower median of the two available
  });
});
