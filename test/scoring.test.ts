import { describe, expect, it } from "vitest";
import { bandFor, computeScore } from "../src/worker/scoring";

const c = (score: number) => ({ score, evidence: "e" });

describe("computeScore", () => {
  it("is the weighted average of criteria scaled to 100", () => {
    const r = computeScore(
      { value_proposition: c(8), cta: c(6), trust: c(4), copy_specificity: c(6), friction: c(10), visual_hierarchy: c(5) },
      true,
    );
    // (25*8 + 20*6 + 15*4 + 15*6 + 15*10 + 10*5) / 1000 * 100 = 67
    expect(r.score).toBe(67);
    expect(r.band).toBe("Needs work");
    expect(r.items.reduce((n, i) => n + i.weight, 0)).toBeCloseTo(100);
  });

  it("redistributes the visual weight when there is no screenshot", () => {
    const r = computeScore({ value_proposition: c(10), cta: c(10), trust: c(0), copy_specificity: c(0), friction: c(0), visual_hierarchy: null }, false);
    // (25*10 + 20*10) / 900 * 100 = 50
    expect(r.score).toBe(50);
    expect(r.items).toHaveLength(5);
    expect(r.items[0].weight).toBeCloseTo(27.8, 1);
  });

  it("bands", () => {
    expect([bandFor(90), bandFor(70), bandFor(50), bandFor(49)]).toEqual(["Strong", "Good", "Needs work", "Weak"]);
  });
});
