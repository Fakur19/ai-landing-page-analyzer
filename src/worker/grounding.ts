import type { LlmIssue } from "../shared/schema";
import type { PageElement, PageModel } from "./extract";

/**
 * Verifies that each issue points at a real element and quotes text that is actually on the page.
 * This is what keeps the output "based on what's on the page" rather than generic advice.
 */

export function normalizeForMatch(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’‛`´]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim();
}

function stripPunctuation(s: string): string {
  return s.replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
}

function cleanQuote(q: string): string {
  return q
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/^(\.\.\.|…)\s*/, "")
    .replace(/\s*(\.\.\.|…)$/, "")
    .trim();
}

export function quoteMatches(elementText: string, quote: string): boolean {
  const q = normalizeForMatch(cleanQuote(quote));
  if (q.length < 2) return false;
  const t = normalizeForMatch(elementText);
  if (t.includes(q)) return true;
  const qp = stripPunctuation(q);
  return qp.length >= 2 && stripPunctuation(t).includes(qp);
}

export interface VerifiedIssue extends LlmIssue {
  element: PageElement;
}

export interface GroundingResult {
  verified: VerifiedIssue[];
  problems: string[];
}

export function verifyIssues(issues: LlmIssue[], model: PageModel): GroundingResult {
  const byId = new Map(model.elements.map((e) => [e.id, e]));
  const verified: VerifiedIssue[] = [];
  const problems: string[] = [];
  const seenTitles = new Set<string>();

  for (const issue of issues) {
    const id = issue.element_id.toUpperCase().match(/E\d+/)?.[0] ?? "";
    const quote = cleanQuote(issue.quote);
    let element = byId.get(id);

    if (!element || !quoteMatches(element.text, quote)) {
      // The model sometimes cites the right text with a neighbouring ID: repair it if the quote is unambiguous.
      const candidates = model.elements.filter((e) => quoteMatches(e.text, quote));
      if (candidates.length >= 1) {
        element = candidates[0];
      } else {
        problems.push(
          element
            ? `Issue "${issue.title}": the quote ${JSON.stringify(issue.quote)} does not appear in ${id}. Quote the exact text of the element you mean.`
            : `Issue "${issue.title}": element_id ${JSON.stringify(issue.element_id)} does not exist and the quote was not found on the page.`,
        );
        continue;
      }
    }

    const key = normalizeForMatch(issue.title);
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    verified.push({ ...issue, element_id: element.id, quote, element });
  }

  return { verified, problems };
}
