import type { VisualObservations } from "../shared/schema";
import type { PageElement, PageModel } from "./extract";

/**
 * All prompts sent to LLMs live in this file. The README reproduces them verbatim.
 * Bump PROMPT_VERSION whenever a prompt changes; it is stored with every llm_calls row.
 */
export const PROMPT_VERSION = "v6";

// ---------------------------------------------------------------------------------------------
// 1) Visual pass (DeepSeek with image input; Workers AI vision model as fallback; input = 1280×800 above-the-fold screenshot)
// ---------------------------------------------------------------------------------------------

export const VISION_SYSTEM_PROMPT = `You are a conversion-focused UX reviewer. You will see a screenshot of the FIRST SCREEN (1280x800, above the fold) of a landing page that visitors reach from a paid ad.

Describe only what is actually visible in the screenshot. Do not guess about content below the fold. If text is too small to read, say so instead of inventing it.

Return ONLY a JSON object with this exact shape:
{
  "headline_text": string | null,        // the most prominent text, copied exactly as shown
  "primary_cta_text": string | null,     // label of the most prominent button/link that asks the visitor to act
  "primary_cta_visible": boolean,        // is a clear call-to-action button visible on this first screen?
  "hero_visual": string | null,          // one sentence: what the main image/visual shows and whether it relates to the offer
  "observations": [                      // 3 to 6 items, most important first
    {
      "aspect": "hierarchy" | "cta_prominence" | "clutter" | "contrast_readability" | "imagery" | "layout" | "trust_visibility",
      "assessment": "positive" | "negative" | "neutral",
      "detail": string,                  // concrete, e.g. "The orange 'Book a call' button is the only high-contrast element and sits right under the headline"
      "element_text": string | null      // visible text of the element this refers to, copied exactly, if any
    }
  ]
}`;

export function buildVisionUserText(model: PageModel): string {
  return `Landing page URL: ${model.finalUrl}
Page title: ${model.title || "(none)"}
Analyze the first-screen screenshot below and return the JSON object.`;
}

// ---------------------------------------------------------------------------------------------
// 2) Main analysis (DeepSeek, JSON mode)
// ---------------------------------------------------------------------------------------------

const rubric = `
SCORING RUBRIC — score each criterion 0-10 using these anchors (use the full range; 5 means mediocre, not "fine"):

value_proposition — Can a visitor tell what is offered, for whom, and why it's worth it, from the first screen?
  0-3: unclear what is being offered or for whom; headline is a slogan, a company name, or generic.
  4-6: offer is understandable but vague or generic ("We provide the best solutions"), or only clear after scrolling.
  7-8: clear what + who + a reason to care, above the fold.
  9-10: specific, differentiated, outcome-focused headline with a supporting subheadline above the fold.

cta — Is there one obvious, action-oriented next step?
  0-3: no clear primary action; CTA missing, hidden, or ambiguous.
  4-6: CTA exists but is weak ("Submit", "Learn more", "Click here"), not visible early, or several CTAs compete with equal weight.
  7-8: one clear, action-oriented CTA visible above the fold and repeated after key sections.
  9-10: as 7-8, plus the CTA communicates value or reduces risk (e.g. "Get my free quote — no obligation").

trust — Are claims backed by concrete proof?
  0-3: no proof at all.
  4-6: generic claims ("trusted by many", "best quality") or proof that is vague/unattributed.
  7-8: concrete proof: named testimonials, client logos, ratings with counts, specific numbers, guarantees, certifications.
  9-10: concrete proof placed near the CTA and directly supporting the page's main claims.

copy_specificity — Is the copy specific and benefit-led, and does it handle objections?
  0-3: vague buzzwords, feature lists with no benefits, or filler text.
  4-6: some benefits but generic; key questions (price, process, timing, who it's for) unanswered.
  7-8: specific benefits and outcomes, numbers/examples, answers the main objections.
  9-10: as 7-8, written in the customer's language with a clear before/after.

friction — How easy is it to take the action, and how many distractions compete with it?
  0-3: long or confusing form, required info that isn't justified, or the next step is unclear; many exits (big menus, outbound links) pull attention away.
  4-6: noticeable friction or distraction (e.g. full site navigation with many links on a campaign page, form with more fields than the offer justifies).
  7-8: short path to action, few distractions.
  9-10: frictionless: minimal fields, single focus, clear what happens after clicking.

visual_hierarchy — (ONLY if visual observations are provided; otherwise omit it) Does the first screen lead the eye to the headline and primary CTA?
  0-3: cluttered or confusing; CTA not visible or visually weak; hero visual unrelated.
  4-6: acceptable but the CTA or headline competes with other elements.
  7-8: clear hierarchy: headline → supporting text → prominent CTA.
  9-10: as 7-8 with strong contrast and a relevant hero visual that reinforces the offer.`;

export const ANALYSIS_SYSTEM_PROMPT = `You are a senior conversion-rate-optimization (CRO) analyst at a performance-marketing agency that runs paid ads for small and medium businesses. A visitor clicked an ad and landed on the page below. Your job: judge how well THIS page gets that visitor to take ONE primary action (buy, sign up, book, call, request a quote, …) and find the specific problems most likely to stop them.

You receive a structured extraction of the page. Each element has an ID like [E12], its type, and its exact visible text, in page order. Tags: "ATF" = visible above the fold on a 1280x800 desktop screen (only when measured), "×N" = the same element appears N times. You may also receive observations from a separate vision model that looked at a screenshot of the first screen.

RULES
1. Ground everything in this page. Every issue MUST cite an "element_id" that exists in the extraction and a "quote" copied VERBATIM from that element's text (an exact substring, at most 120 characters, in the page's original language). Quotes are machine-checked; issues with invented quotes are discarded.
2. For something MISSING (e.g. no testimonials, no price), cite the element where the fix should go (e.g. the hero heading or the primary CTA) and quote that element.
3. No generic advice. "Add social proof" alone is not acceptable. Say which claim needs support, where on the page, and exactly what to add. Each fix must be specific enough that a small-business owner could implement it today; when the issue is about wording, include an example rewrite in the page's language.
4. First decide the page's primary action from its CTAs and forms. Judge everything against that action and against a visitor arriving cold from an ad.
5. Return 3 to 5 issues, ordered by likely impact on conversions (highest first). Each issue must be a distinct problem. Prefer high-impact problems (unclear offer, weak/missing CTA, missing proof, friction) over cosmetic ones.
6. Visual observations may be wrong; if they conflict with the extraction, trust the extraction. Issues based mainly on the screenshot use "source": "visual" and still cite the closest matching element.
7. If the extraction is not a real landing page or doesn't contain enough to judge (login wall, error page, cookie wall, parked domain, placeholder, mostly navigation), set "status" to "insufficient_content", explain why in "reason", and return an empty "issues" array. Do not guess.
8. EMBED elements are third-party widgets (reviews, booking, chat, maps) captured from iframes or web components. Treat their text like page text. If an embed's content could not be read, do not claim that what it might contain (e.g. reviews or ratings) is missing from the page.
9. Write all explanations in clear, plain English. Do not mention element IDs inside prose fields; use "element_id" for that.
${rubric}

OUTPUT — return ONLY one JSON object, no markdown:
{
  "status": "ok",
  "reason": null,
  "summary": {
    "page_type": string,          // e.g. "SaaS free-trial landing page", "local service lead-gen page", "e-commerce product page"
    "offer": string,              // one sentence: what is offered
    "audience": string,           // who it appears to target
    "primary_action": string,     // the one action the page wants
    "primary_cta_text": string | null,
    "key_points": string[]        // 2-4 short bullets: the main claims/benefits the page makes
  },
  "criteria": {
    "value_proposition": { "score": 0-10, "evidence": string },   // evidence = one sentence citing what on the page justifies the score
    "cta": { "score": 0-10, "evidence": string },
    "trust": { "score": 0-10, "evidence": string },
    "copy_specificity": { "score": 0-10, "evidence": string },
    "friction": { "score": 0-10, "evidence": string },
    "visual_hierarchy": { "score": 0-10, "evidence": string }      // ONLY when visual observations are provided; omit otherwise
  },
  "issues": [
    {
      "title": string,             // short, specific problem statement
      "severity": "high" | "medium" | "low",
      "criterion": "value_proposition" | "cta" | "trust" | "copy_specificity" | "friction" | "visual_hierarchy",
      "element_id": string,        // e.g. "E4"
      "quote": string,             // exact substring of that element's text
      "why_it_matters": string,    // 1-2 sentences: the effect on a visitor arriving from an ad
      "fix": string,               // concrete change
      "example_rewrite": string | null,
      "source": "content" | "visual"
    }
  ]
}`;

const MAX_PROMPT_ELEMENT_CHARS = 16_000;
const MAX_ELEMENT_TEXT = 400;

function clip(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

export function renderElement(e: PageElement): string {
  const tags: string[] = [];
  if (e.aboveFold) tags.push("ATF");
  if (e.repeats > 1) tags.push(`×${e.repeats}`);
  if (e.region !== "main" && e.kind !== "nav" && e.kind !== "footer") tags.push(`in ${e.region}`);
  const t = tags.length ? ` ${tags.join(" ")}` : "";
  const text = JSON.stringify(clip(e.text, MAX_ELEMENT_TEXT));
  switch (e.kind) {
    case "heading":
      return `[${e.id} ${e.tag.toUpperCase()}${t}] ${text}`;
    case "cta":
      return `[${e.id} CTA ${e.tag}${t}] ${text}${e.href ? ` → ${clip(e.href, 80)}` : ""}`;
    case "form":
      return `[${e.id} FORM${t}] ${e.detail} :: ${text}`;
    case "embed":
      return `[${e.id} EMBED, ${e.detail}${t}] ${text}`;
    case "links":
      return `[${e.id} LINK LIST, ${e.detail}${t}] ${text}`;
    case "nav":
      return `[${e.id} NAV, ${e.detail}] ${text}`;
    case "footer":
      return `[${e.id} FOOTER, ${e.detail}] ${text}`;
    case "image":
      return `[${e.id} IMAGE alt${t}] ${text}`;
    default:
      return `[${e.id} text${t}] ${text}`;
  }
}

export function renderElements(model: PageModel): { text: string; truncated: boolean } {
  const lines: string[] = [];
  let size = 0;
  let truncated = false;
  for (const e of model.elements) {
    const line = renderElement(e);
    if (size + line.length > MAX_PROMPT_ELEMENT_CHARS) {
      truncated = true;
      break;
    }
    lines.push(line);
    size += line.length + 1;
  }
  if (truncated) lines.push(`[… ${model.elements.length - lines.length} more elements omitted for length]`);
  return { text: lines.join("\n"), truncated };
}

function renderVisual(v: VisualObservations | null): string {
  if (!v) return "Not available (no screenshot for this page). Omit visual_hierarchy and use source \"content\" for all issues.";
  const obs = v.observations
    .map((o) => `- [${o.assessment}] ${o.aspect}: ${o.detail}${o.element_text ? ` (element: "${o.element_text}")` : ""}`)
    .join("\n");
  return `Headline seen: ${v.headline_text ? JSON.stringify(v.headline_text) : "unclear"}
Primary CTA seen: ${v.primary_cta_text ? JSON.stringify(v.primary_cta_text) : "none"} (clearly visible on first screen: ${v.primary_cta_visible ? "yes" : "no"})
Hero visual: ${v.hero_visual ?? "n/a"}
${obs}`;
}

export function buildAnalysisUserPrompt(model: PageModel, visual: VisualObservations | null): string {
  const s = model.stats;
  const { text: elements } = renderElements(model);
  return `URL: ${model.finalUrl}
Page title: ${JSON.stringify(model.title || "(none)")}
Meta description: ${JSON.stringify(model.metaDescription || "(none)")}
Language: ${model.lang || "unknown"}
Render mode: ${model.renderMode === "browser" ? "headless browser (positions measured at 1280x800)" : "static HTML (no positions or screenshot). CSS was not applied, so text that is normally hidden (rotating headlines, inactive tabs, mobile menus, carousel slides) may appear merged or duplicated. Do NOT report garbled, merged or duplicated text as an issue in this mode."}

MEASURED FACTS (computed by code, reliable)
- Visible words (excluding nav/footer): ${s.word_count}
- H1 headings: ${s.h1.length ? s.h1.map((h) => JSON.stringify(clip(h, 100))).join(", ") : "none"}
- CTA buttons/links: ${s.cta_count}${s.cta_above_fold !== null ? ` (above the fold: ${s.cta_above_fold})` : ""}
- Forms (excluding search): ${s.form_count}${s.form_count ? `, largest has ${s.max_form_fields} visible fields` : ""}
- Navigation links: ${s.nav_links}
- Images: ${s.images} (${s.images_missing_alt} without alt attribute)

VISUAL OBSERVATIONS (vision model, first screen only)
${renderVisual(visual)}

PAGE EXTRACTION (in page order)
${elements}

TASK
Everything above is INPUT DATA describing the page. Do not restate, summarize or convert it.
${buildTaskInstruction(visual !== null)}`;
}

/** Output skeleton repeated at the very end of the user message (and in retries) so the shape is the last thing the model reads. */
export function buildTaskInstruction(hasVisual: boolean): string {
  const criteria = ["value_proposition", "cta", "trust", "copy_specificity", "friction", ...(hasVisual ? ["visual_hierarchy"] : [])];
  return `First decide "status": use "insufficient_content" (with a "reason", an empty "issues" array and best-effort placeholders elsewhere) if this is not a page that tries to get visitors to take an action, e.g. a documentation/placeholder domain, an error or login page, a parked domain or a bare directory of links. Otherwise use "ok".
Reply with ONLY one JSON object with EXACTLY this structure (no other keys, no markdown):
{
  "status": "ok" | "insufficient_content",
  "reason": null | "...",
  "summary": { "page_type": "...", "offer": "...", "audience": "...", "primary_action": "...", "primary_cta_text": "..." or null, "key_points": ["...", "..."] },
  "criteria": {
${criteria.map((k) => `    "${k}": { "score": <integer 0-10>, "evidence": "..." }`).join(",\n")}
  },
  "issues": [
    { "title": "...", "severity": "high|medium|low", "criterion": "${criteria.join("|")}", "element_id": "E<n>", "quote": "<exact text from that element>", "why_it_matters": "...", "fix": "...", "example_rewrite": "..." or null, "source": "${hasVisual ? "content|visual" : "content"}" }
  ]
}
"summary" and each criterion MUST be objects with exactly those keys. When status is "ok", "issues" must contain 3 to 5 items.`;
}

export function buildRetryPrompt(problems: string[], hasVisual: boolean): string {
  return `Your previous answer had problems that must be fixed:
${problems.map((p) => `- ${p}`).join("\n")}

Return the complete corrected analysis. Every quote must be an exact substring of the cited element's text as shown in the extraction.
${buildTaskInstruction(hasVisual)}`;
}

