import { describe, expect, it } from "vitest";
import type { LlmIssue } from "../src/shared/schema";
import { extractPage } from "../src/worker/extract";
import { quoteMatches, verifyIssues } from "../src/worker/grounding";

const model = extractPage(
  `<body><h1>We’re the  best   agency</h1><p>Contact us today for a quote.</p><a class="btn" href="/c">Submit</a></body>`,
  { requestedUrl: "https://x.test", finalUrl: "https://x.test", renderMode: "static" },
);
const issue = (element_id: string, quote: string, title = "t"): LlmIssue => ({
  title,
  severity: "high",
  criterion: "value_proposition",
  element_id,
  quote,
  why_it_matters: "because it matters a lot",
  fix: "do something specific here",
  example_rewrite: null,
  source: "content",
});

describe("quoteMatches", () => {
  it("normalises whitespace, case, curly quotes and trailing ellipses", () => {
    expect(quoteMatches("We’re the  best agency", "we're the best…")).toBe(true);
    expect(quoteMatches("Contact us today", '"Contact us"')).toBe(true);
    expect(quoteMatches("Contact us today", "Call us today")).toBe(false);
  });
});

describe("verifyIssues", () => {
  it("accepts grounded issues and rejects invented quotes", () => {
    const { verified, problems } = verifyIssues(
      [issue("E1", "the best agency", "a"), issue("E2", "Free shipping worldwide", "b")],
      model,
    );
    expect(verified.map((v) => v.title)).toEqual(["a"]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("Free shipping worldwide");
  });

  it("repairs a wrong element id when the quote exists elsewhere", () => {
    const { verified } = verifyIssues([issue("E1", "Submit")], model);
    expect(verified[0].element_id).toBe("E3");
    expect(verified[0].element.kind).toBe("cta");
  });

  it("drops duplicate issues", () => {
    const { verified } = verifyIssues([issue("E1", "best agency", "Same"), issue("E2", "Contact us", "same")], model);
    expect(verified).toHaveLength(1);
  });
});
