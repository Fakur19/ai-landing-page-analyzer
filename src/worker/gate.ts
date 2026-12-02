import { AnalysisError } from "./errors";
import type { PageModel } from "./extract";

export const MIN_WORDS = 80;

const CHALLENGE_PATTERNS: RegExp[] = [
  /just a moment\.{3}/i,
  /attention required!? \| cloudflare/i,
  /checking (if the site connection is secure|your browser)/i,
  /verify(ing)? you are (a )?human/i,
  /enable javascript and cookies to continue/i,
  /access denied/i,
  /are you a robot/i,
  /(complete|solve) the captcha/i,
  /request unsuccessful\. incapsula/i,
  /pardon our interruption/i,
];

const PARKED_PATTERNS: RegExp[] = [
  /this domain (is|may be) for sale/i,
  /buy this domain/i,
  /domain (is )?parked/i,
  /under construction/i,
  /coming soon/i,
];

/**
 * Deterministic checks that run BEFORE any LLM call. If the page can't be read or has too little
 * content we say so explicitly instead of letting the model guess.
 */
export function assertAnalyzable(model: PageModel): void {
  const words = model.stats.word_count;
  const head = `${model.title}\n${model.fullText.slice(0, 600)}`;

  if (words < 300 && CHALLENGE_PATTERNS.some((re) => re.test(head))) {
    throw new AnalysisError(
      "blocked",
      "The site showed a bot-protection or access-check page instead of its content, so we can't analyze it.",
      `Page title: "${model.title}"`,
    );
  }

  if (words < MIN_WORDS) {
    const jsShell = model.renderMode === "static" && model.scriptCount > 5;
    throw new AnalysisError(
      "insufficient_content",
      jsShell
        ? `Only ${words} words of readable text were found. The page seems to build its content with JavaScript and the browser renderer was unavailable, so there isn't enough to analyze reliably.`
        : `Only ${words} words of readable text were found (minimum is ${MIN_WORDS}). There isn't enough content to analyze reliably.`,
      model.title ? `Page title: "${model.title}"` : undefined,
    );
  }

  if (words < 200 && PARKED_PATTERNS.some((re) => re.test(head))) {
    throw new AnalysisError(
      "insufficient_content",
      "This looks like a parked, placeholder or 'coming soon' page rather than a real landing page.",
      `Page title: "${model.title}"`,
    );
  }

  const hasHeading = model.elements.some((e) => e.kind === "heading");
  const hasAction = model.elements.some((e) => e.kind === "cta" || e.kind === "form");
  if (!hasHeading && !hasAction && words < 200) {
    throw new AnalysisError(
      "insufficient_content",
      "The page has no headings and no buttons or forms, and very little text. There's no landing-page structure to evaluate.",
    );
  }
}
