# AI Landing Page Analyzer

Paste the URL of a landing page and get a conversion review: an overall **score**, a **page summary**, and **3–5 specific issues**. Each issue points at the exact element on the page (quoted and boxed on a screenshot) and explains why it matters and how to fix it.

**Live app:** https://ai-landing-page-analyzer.slimshady-works.workers.dev · Built for the KPI Media Associate AI Engineer take-home.

![Start page: a real result being scanned, with findings pinned to the page](docs/screenshots/landing.png)

## At a glance

- **Grounded, not generic.** Every issue quotes an element of the page. Code checks that the quote really is in that element; findings that can't be verified are dropped.
- **The score is computed in code.** The model rates six criteria 0–10 against a written rubric. Three samples run in parallel, and the median of each criterion is weighted into the 0–100 score.
- **Refuses what it can't read.** Bot walls, error pages, parked and near-empty pages are rejected with the reason, before any LLM call.
- **Sees the page.** A headless browser records where every element sits and takes screenshots; a vision pass reviews the first screen (the optional feature).
- **Every LLM call is logged** in one D1 table: request, raw output, tokens, latency, status and errors.

**Contents:** [Results](#results-on-three-test-pages) · [How it works](#how-the-app-works) · [Scoring](#how-the-score-is-decided) · [LLM log](#llm-call-log) · [Prompts](#prompts) · [Limitations](#limitations-and-trade-offs) · [Run it](#run-it-locally)

| | |
|---|---|
| Language | TypeScript (strict) |
| Frontend | React 19 + Vite + Tailwind CSS 4 |
| Backend | Hono on a Cloudflare Worker (same Worker serves the SPA) |
| Database | Cloudflare D1 (`llm_calls` log table + `analyses`) |
| AI | DeepSeek `deepseek-v4.1-flash` (OpenAI-compatible gateway) for both the analysis and the visual pass (it accepts images); Workers AI `llama-4-scout-17b-16e-instruct` as the vision fallback |
| Rendering | Cloudflare Browser Rendering (headless Chrome via `@cloudflare/puppeteer`) |
| Hosting | Cloudflare Workers |


---

## Results on three test pages

<!-- TEST-PAGES:START -->
| Page | Score | Samples | Mode | Main findings |
|---|---|---|---|---|
| [Barker Beds](https://bigbarker.com/) | **76** (Good) | 76 · 76 · 74 | browser | Clinical/science claim lacks on-screen substantiation above the fold; Vet endorsement cut off at bottom edge of first screen; Competing CTA in announcement bar dilutes primary action |
| [Shopify free trial](https://www.shopify.com/free-trial) | **62** (Needs work) | 58 · 62 · 61 | browser | Headline doesn't explain what Shopify is or what the visitor gets; Trial discount figure is unexplained and looks like a bait-and-switch; No trust signals near the email signup form |
| [Pinhome – AC cleaning, Jakarta Barat](https://www.pinhome.id/pinhome-home-service/service-cuci-ac/jakarta-barat) | **57** (Needs work) | 58 · 53 · 58 | static | No booking CTA in the main page flow — ordering requires leaving the site to download an app; Header navigation and property CTAs compete with the AC service offer; No prices shown for any AC service |

### Barker Beds: 76/100

A direct-to-consumer brand selling orthopedic beds for large dogs: one hero, one "Shop all beds" button, lots of proof further down. [Open the live result](https://ai-landing-page-analyzer.slimshady-works.workers.dev/?id=73301fbf-b8d1-400f-a061-dc4a3128c14e).

Breakdown: Clarity of offer 8/10, Call to action 8/10, Trust & proof 7/10, Specific, benefit-led copy 8/10, Low friction & focus 6/10, Visual hierarchy 8/10.

[![Barker Beds result (top of the page; click for the full-page screenshot)](docs/screenshots/bigbarker-preview.png)](docs/screenshots/bigbarker.png)

<sub>Top of the result page. [Full-page screenshot](docs/screenshots/bigbarker.png).</sub>

### Shopify free trial: 62/100

A focused SaaS sign-up page: one email form, very few exits. [Open the live result](https://ai-landing-page-analyzer.slimshady-works.workers.dev/?id=d1fa376a-6d8c-4066-8609-d72c8d366e2f).

Breakdown: Clarity of offer 6/10, Call to action 7/10, Trust & proof 4/10, Specific, benefit-led copy 6/10, Low friction & focus 8/10, Visual hierarchy 6/10.

[![Shopify free trial result (top of the page; click for the full-page screenshot)](docs/screenshots/shopify-preview.png)](docs/screenshots/shopify.png)

<sub>Top of the result page. [Full-page screenshot](docs/screenshots/shopify.png).</sub>

### Pinhome – AC cleaning, Jakarta Barat: 57/100

**The page with clear problems.** An Indonesian local-service page an ad would point to, but it has no booking button (ordering means downloading an app) and it carries the whole property-marketplace navigation. Pinhome answers the headless browser with HTTP 403, so this run also shows the **fallback path** (raw HTML, no screenshot, visual hierarchy excluded from the score). [Open the live result](https://ai-landing-page-analyzer.slimshady-works.workers.dev/?id=c7c1e981-be3d-460a-b736-5030aad3c261).

Breakdown: Clarity of offer 7/10, Call to action 4/10, Trust & proof 8/10, Specific, benefit-led copy 6/10, Low friction & focus 3/10.

[![Pinhome – AC cleaning, Jakarta Barat result (top of the page; click for the full-page screenshot)](docs/screenshots/pinhome-preview.png)](docs/screenshots/pinhome.png)

<sub>Top of the result page. [Full-page screenshot](docs/screenshots/pinhome.png).</sub>

**Reading the results.** The three pages land in different bands, for different reasons:
- Barker Beds is the strongest (76). The offer is clear and the proof is real (a named vet quote, a 10-year warranty, 10,355 five-star reviews). It loses points on focus: the quiz in the announcement bar competes with "Shop all beds", and the "clinically proved" claim isn't backed up on the first screen.
- Shopify's trial page is focused (friction 8/10, CTA 7/10). It loses points because it has almost no proof near the form and a headline that doesn't say what you get.
- Pinhome is the weakest where it matters for ad traffic: call to action 4/10 and friction 3/10.

Results were captured on 2026-12-03 from the deployed app (`prompt_version` v6). Scores vary by about ±3 between runs (see "How the score is decided").
<!-- TEST-PAGES:END -->

---

## How the app works

![Pipeline: guard, render, extract and gate run in code; a vision pass and three parallel analysis samples are the model calls; quotes are verified and the score is computed in code; every model call is logged](docs/pipeline.svg)

| # | Step | What happens | Code |
|---|---|---|---|
| 1 | Guard | Only public `http(s)` URLs. Private, link-local and metadata IPs and URLs with credentials are rejected. | `urlGuard.ts` |
| 2 | Render | Headless Chrome (Cloudflare Browser Rendering) at 1280×800 records every element's position, reads iframe and shadow-DOM text, and takes a first-screen and a full-page screenshot. Plain `fetch` if the browser is unavailable. | `render.ts` |
| 3 | Extract | HTML becomes an ordered page model (`E1…En`: type, exact text, position), plus facts counted in code: CTAs, form fields, nav links, word count. | `extract.ts` |
| 4 | Gate | Unreachable, non-HTML, bot-protected, parked or too-thin pages are refused with the reason. No tokens spent. | `gate.ts` |
| 5 | Look | Vision pass on the first screen: headline, CTA visibility, 3–6 observations. DeepSeek, Workers AI as backup, 30 s time-box each. | `llm.ts` |
| 6 | Judge | Three parallel DeepSeek samples (temperature 0.6): summary, six criterion scores, 3–5 issues. | `analyze.ts` |
| 7 | Verify | zod schema check, then every quote must occur in the element it cites. One corrective retry if no sample has 3 verified issues. | `grounding.ts` |
| 8 | Score | Median per criterion, weighted total computed in code. | `scoring.ts` |
| 9 | Save & stream | Stored in D1 with a share link (`/?id=…`). Progress streamed as NDJSON. 10-minute cache, 20 analyses per hour per IP. | `index.ts` |

<details>
<summary><b>Step-by-step details</b></summary>

1. **URL guard** (`src/worker/urlGuard.ts`): only `http(s)` on standard ports. Rejects localhost, private, link-local and metadata IPs, `.local`/`.internal` hosts, and URLs with credentials in them.
2. **Render** (`render.ts`): the page is opened at 1280×800 in Cloudflare Browser Rendering. The renderer waits for network idle, scrolls through the page once to trigger lazy content, and removes fixed cookie/consent overlays. Then a script runs in the page:
   - It stamps every element with its position (`data-lpa-rect`) and marks invisible ones (`data-lpa-hidden`).
   - It copies text out of iframes (including cross-origin ones, such as a Feefo review widget) and out of shadow DOM, because neither is part of `page.content()`.
   - It takes two screenshots: the first screen (for the vision model) and the full page, capped at 5000 px (for the UI; JPEG quality 72, dropping to 50 if the file wouldn't fit in a D1 row). Before the full-page shot, entrance animations are finished instantly: the capture briefly resizes the page, and some themes restart their animations, which once hid a hero headline.

   If the browser is unavailable, the app falls back to a plain `fetch` of the HTML and says so in the result.
3. **Extract** (`extract.ts`): the HTML becomes an ordered **page model**. Each meaningful element gets an ID (`E1…En`), a type, its exact visible text, and its position:
   - Element types: heading, text block, CTA, form (with fields and submit button), navigation, link list, image alt text, embedded widget, footer.
   - Hidden content, scripts and cookie banners are dropped.
   - Repeated CTAs are merged and counted (`×3`).

   Deterministic facts are measured in code: word count, H1, number of CTAs (and how many are above the fold), form fields, navigation links, and images without alt text.
4. **Content gate** (`gate.ts`): before any LLM call, the app refuses to analyze and says exactly why if:
   - the page is unreachable or returns an HTTP error,
   - it isn't HTML,
   - it shows a bot-protection page ("Just a moment…", captcha),
   - it has fewer than 80 words of readable text,
   - it looks parked or "coming soon",
   - or it has no headings, CTAs or forms at all.

   The model can also decline (`status: "insufficient_content"`), for example on a documentation placeholder like `example.com`.
5. **Visual pass** (optional feature): a vision model looks at the first-screen screenshot. It reports the headline it sees, whether a CTA is clearly visible, and 3–6 observations about hierarchy, clutter, contrast and imagery. It uses the same DeepSeek model as the analysis (about 5 s). If that call fails, a Workers AI vision model (`llama-4-scout`) is tried as a fallback; each attempt is time-boxed to 30 s. If both fail, the analysis continues without visual notes, visual hierarchy is left out of the score, and the result says so.
6. **Analysis**: DeepSeek gets the page model, the measured facts and the visual notes. It returns a JSON summary, a 0–10 score per criterion against a written rubric, and 3–5 issues. **Three samples run in parallel** (see "How the score is decided").
7. **Validation and grounding** (`grounding.ts`): the output is checked against a zod schema. Then **every issue's quote must actually occur in the element it cites**; matching ignores whitespace, case and curly quotes. Quotes found in a different element are re-pointed to that element. Invented quotes are discarded. If no sample produces at least 3 verifiable issues, the model gets one corrective retry that lists the exact problems. Unverifiable findings are never shown.
8. **Score**: computed in code from the per-criterion medians. The LLM never outputs the overall number.
9. **Result**: progress is streamed to the browser as NDJSON. The finished analysis is stored in D1 and gets a shareable link (`/?id=…`). The same URL analyzed again within 10 minutes is served from cache (with a "Re-analyze" button). There is a simple per-IP limit of 20 analyses per hour.

</details>

### What the result page shows

- **Score card**: the score, the summary and a per-criterion breakdown, so the number explains itself.
- **Issue cards**: a crop of the screenshot around the cited element (outlined), the verified quote, why it matters, the fix and suggested copy. The crop is pure CSS, so no image processing runs on the server.
- **Page viewer**: the full-page screenshot with numbered markers and the fold line. Hovering an issue spotlights its element; *Expand* opens a full-size view that steps through the issues with ← →.

![Issue card with element crop, and the page viewer spotlighting the same element](docs/screenshots/viewer-spotlight.png)

### Why it is built this way

- **"Point to the exact part of the page"** needs stable references. Element IDs plus verbatim quotes make each finding checkable. The positions captured in the browser turn those references into boxes on the screenshot.
- **"Based on what's on the page, not generic advice"** is enforced in code, not only asked for in the prompt. An issue that can't be tied to real page text is dropped. Measured facts (CTA counts, fields, fold position) come from code, so the model doesn't have to guess them.
- **"If the page can't be read, say so"**: deterministic checks run first. That makes these failures cheap, fast and explainable, and no tokens are spent on a captcha page.
- **The extractor is designed around real pages**, and each problem found in testing became a unit test:
  - Text from a third-party review widget is captured. Otherwise the model may claim "no reviews".
  - Custom dropdowns that hide the native `<select>` are still counted as form fields.
  - A long run of plain links (a project directory) is treated as a link list, not 30 CTAs.
  - Menu toggle buttons are not CTAs.
  - The cookie-banner filter only matches whole tokens, so `class="trusted-partners"` survives.
- **Reasoning ("thinking") mode is off, based on a measurement.** On the same stored inputs, `reasoning_effort: "high"` was 2–3× slower, used about 3× the output tokens, scored 4–8 points lower and was less consistent, with the same 100% grounding rate.

<details>
<summary>Measurement: three pages × 5 samples, default vs. <code>reasoning_effort: "high"</code></summary>

The exact analysis inputs stored in `llm_calls` were replayed. LINGsCARS was an earlier test page; it was replaced in the results above because lingscars.com blocks visitors from some regions (including Indonesia). Replaying its stored input doesn't need the live site.

| Page | Setting | Scores (5 samples) | Spread | Latency (median) | Output tokens (median) | Quotes found on page |
|---|---|---|---|---|---|---|
| Shopify free trial | default | 62, 64, 63, 59, 57 | 7 | 9.9 s | 1,463 | 25/25 |
| | high | 56, 62, 56, 58, 65 | 9 | 22.5 s | 3,203 | 25/25 |
| LINGsCARS | default | 62, 62, 57, 61, 56 | 6 | 17.1 s | 1,619 | 25/25 |
| | high | 53, 52, 61, 52, 57 | 9 | 38.3 s | 4,785 | 25/25 |
| Pinhome | default | 56, 54, 54, 56, 58 | 4 | 11.4 s | 1,589 | 25/25 |
| | high | 52, 50, 57, 50, 51 | 7 | 35.4 s | 4,817 | 25/25 |

Thinking was 2–3× slower and used about 3× the output tokens. It was *less* consistent (larger spread), and it scored 4–8 points lower across the board. That makes it stricter, not demonstrably more accurate. The issues covered the same themes; a few were sharper (e.g. "the 'Termurah' price-match promise can't be verified because no price is shown"). Grounding was 100% in both settings. For a tool where the user waits for the result, that trade isn't worth it. The heavy lifting for accuracy is done in code anyway: grounding, the code-computed score, and the median of three samples.

</details>

---

## How the score is decided

Each criterion is scored **0–10** by the LLM against written anchors (the full rubric is in the prompt below). The overall score is the weighted average, scaled to 0–100:

| Criterion | Weight | Question |
|---|---|---|
| Clarity of offer | 25% | Within the first screen, can a visitor tell what is offered, for whom, and why it is worth it? |
| Call to action | 20% | Is there one obvious, action-oriented next step that is visible early and repeated where needed? |
| Trust & proof | 15% | Does the page back its claims with concrete proof (testimonials, logos, numbers, guarantees)? |
| Specific, benefit-led copy | 15% | Is the copy specific and outcome-focused, and does it answer likely objections? |
| Low friction & focus | 15% | Is taking the action easy (short forms, few competing exits, clear next step)? |
| Visual hierarchy | 10% | Does the first screen visually lead the eye to the headline and the primary CTA? |

```
score = round( Σ weight_i × score_i / (10 × Σ weight_i) × 100 )
```

- The weights reflect what usually decides whether ad traffic converts: understanding the offer and seeing the next step matter most.
- If there is no screenshot (fallback mode), **visual hierarchy is dropped and its weight is spread proportionally** over the other five criteria, instead of guessing.
- Bands: **85+ Strong · 70–84 Good · 50–69 Needs work · <50 Weak**.
- **Stability:** single LLM runs swung by ±7 points between visits of the same page. The causes were tiny input differences: a live visitor counter, a rotating footer greeting, a paraphrased visual note. Temperature 0 didn't help; it only made the three samples identical to each other. So the app runs **three independent samples at temperature 0.6**, takes the **median of each criterion**, and shows the evidence sentence from the sample that produced that median. Repeated runs of the same page now land within about ±3 points. The individual sample totals are shown under the breakdown for transparency.
- The issues come from one coherent sample: the verified sample whose own score is closest to the median.

The score is a heuristic for prioritizing fixes, not a prediction of conversion rate.

---

## LLM call log

Every LLM call (vision, the three analysis samples, any retry, and failures too) is written to one D1 table, `llm_calls`:

| Column | Content |
|---|---|
| `input` | full request: model, parameters and all messages. Inline screenshots are replaced by `[inline image image/jpeg, ~95 KB, sha256:…]` to keep rows small |
| `output` | raw model output |
| `input_tokens`, `output_tokens`, `total_tokens` | as reported by the provider |
| `latency_ms` | wall-clock response time |
| `status`, `error` | `ok` / `error` plus the error message (HTTP status, timeout, …) |
| `analysis_id`, `purpose`, `model`, `provider`, `prompt_version`, `created_at` | to group and compare calls |

Schema: [`migrations/0001_init.sql`](migrations/0001_init.sql).

<!-- LOG-SAMPLE:START -->
Sample rows from the production `llm_calls` table (`wrangler d1 execute landing-analyzer --remote`). `input` and `output` are truncated here; the table stores them in full.

**A successful analysis** (Shopify homepage): one visual-pass call plus three parallel analysis samples, all on DeepSeek. (`provider` stores the endpoint host; it is shown generically here. The base URL is configurable via `LLM_BASE_URL`.)

| created_at | provider | model | purpose | in tok | out tok | total | latency ms | status | input (start) | output (start) |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-03T01:00:27.691Z | openai-compatible | `deepseek-v4.1-flash` | visual | 1033 | 486 | 1519 | 4678 | ok | `{"model":"deepseek-v4.1-flash","messages":[{"role":"system","content":…` (1937 chars) | `{\n  "headline_text": "Be the next",\n  "primary_cta_text": "S…` (2043 chars) |
| 2026-12-03T01:00:37.341Z | openai-compatible | `deepseek-v4.1-flash` | analysis | 5880 | 1498 | 7378 | 9639 | ok | `{"model":"deepseek-v4.1-flash","messages":[{"role":"system","content":…` (21282 chars) | `{\n  "status": "ok",\n  "reason": null,\n  "summary": {\n    "pa…` (6164 chars) |
| 2026-12-03T01:00:37.518Z | openai-compatible | `deepseek-v4.1-flash` | analysis | 5880 | 1516 | 7396 | 9809 | ok | `{"model":"deepseek-v4.1-flash","messages":[{"role":"system","content":…` (21282 chars) | `{\n  "status": "ok",\n  "reason": null,\n  "summary": {\n    "pa…` (6315 chars) |
| 2026-12-03T01:00:37.942Z | openai-compatible | `deepseek-v4.1-flash` | analysis | 5880 | 1358 | 7238 | 10236 | ok | `{"model":"deepseek-v4.1-flash","messages":[{"role":"system","content":…` (21282 chars) | `{"status":"ok","reason":null,"summary":{"page_type":"SaaS e-…` (5887 chars) |

**Failures are logged too**, with `status = error` and the error message. For example, an early visual-pass call (it then ran on Workers AI) that hit its time-box. The visual pass is optional: when it fails, the analysis goes on without visual notes and the result says so.

| created_at | model | purpose | latency ms | status | error |
|---|---|---|---|---|---|
| 2026-12-02T17:02:24.729Z | `@cf/meta/llama-4-scout-17b-16e-instruct` | visual | 40000 | error | timed out after 40s |

<!-- LOG-SAMPLE:END -->

---

## Prompts

<!-- PROMPTS:START (generated by `npm run docs:prompts`, do not edit by hand) -->
Prompt version: `v6` (stored in every `llm_calls` row). Source: [`src/worker/prompts.ts`](src/worker/prompts.ts). Each prompt is shown in full; click to expand.

### 1. Visual pass (DeepSeek with image input; Workers AI `llama-4-scout` as fallback)

Asks for the headline and primary CTA as seen, and 3–6 observations on hierarchy, clutter, contrast and imagery, as JSON.

<details>
<summary>System prompt (19 lines)</summary>

````text
You are a conversion-focused UX reviewer. You will see a screenshot of the FIRST SCREEN (1280x800, above the fold) of a landing page that visitors reach from a paid ad.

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
}
````

</details>

<details>
<summary>User message: this text + the 1280×800 first-screen screenshot as an inline JPEG (3 lines)</summary>

````text
Landing page URL: https://acme.test/
Page title: Acme Plumbing – 24/7 Emergency Plumbers in Austin
Analyze the first-screen screenshot below and return the JSON object.
````

</details>

### 2. Main analysis: system prompt (DeepSeek, 3 parallel samples at temperature 0.6)

The role, the grounding rules (quote exact text of a cited element, don't claim something is missing if an embed couldn't be read), the 0–10 rubric with anchors for each criterion, and the JSON output shape.

<details>
<summary>System prompt (87 lines)</summary>

````text
You are a senior conversion-rate-optimization (CRO) analyst at a performance-marketing agency that runs paid ads for small and medium businesses. A visitor clicked an ad and landed on the page below. Your job: judge how well THIS page gets that visitor to take ONE primary action (buy, sign up, book, call, request a quote, …) and find the specific problems most likely to stop them.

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
  9-10: as 7-8 with strong contrast and a relevant hero visual that reinforces the offer.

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
}
````

</details>

### 3. Main analysis: user message

Built per page by `buildAnalysisUserPrompt()`. Example generated from the test fixture `test/fixtures/landing.html` (static mode, so no positions or visual notes):

<details>
<summary>Example user message (52 lines)</summary>

````text
URL: https://acme.test/
Page title: "Acme Plumbing – 24/7 Emergency Plumbers in Austin"
Meta description: "Fast, licensed plumbers in Austin. Call now."
Language: en
Render mode: static HTML (no positions or screenshot). CSS was not applied, so text that is normally hidden (rotating headlines, inactive tabs, mobile menus, carousel slides) may appear merged or duplicated. Do NOT report garbled, merged or duplicated text as an issue in this mode.

MEASURED FACTS (computed by code, reliable)
- Visible words (excluding nav/footer): 71
- H1 headings: "Emergency plumbing in Austin, fixed in 60 minutes"
- CTA buttons/links: 3
- Forms (excluding search): 1, largest has 4 visible fields
- Navigation links: 5
- Images: 0 (0 without alt attribute)

VISUAL OBSERVATIONS (vision model, first screen only)
Not available (no screenshot for this page). Omit visual_hierarchy and use source "content" for all issues.

PAGE EXTRACTION (in page order)
[E1 CTA a ×2 in nav] "Get a free quote" → /quote
[E2 NAV, 5 links] "Home · Services · About · Blog · Get a free quote"
[E3 H1] "Emergency plumbing in Austin, fixed in 60 minutes"
[E4 text] "Licensed, insured plumbers available 24/7. Upfront pricing, no call-out fee."
[E5 CTA a] "Call (512) 555-0100" → tel:+15125550100
[E6 H2] "Why Austin homeowners choose Acme"
[E7 text] "Over 4,000 jobs completed since 2012"
[E8 text] "Rated 4.9 stars from 812 Google reviews"
[E9 text] "Fast response guaranteed"
[E10 text] "\"They fixed our burst pipe at 2am. Lifesavers!\" — Maria G., South Austin"
[E11 H2] "Request your free quote"
[E12 FORM] form; 4 visible field(s) (Full name*, Email*, Phone number, Describe the problem); submit button "Send my request" :: "Full name Email Send my request"
[E13 FOOTER, 2 links] "© 2026 Acme Plumbing LLC. All rights reserved. Privacy Terms"

TASK
Everything above is INPUT DATA describing the page. Do not restate, summarize or convert it.
First decide "status": use "insufficient_content" (with a "reason", an empty "issues" array and best-effort placeholders elsewhere) if this is not a page that tries to get visitors to take an action, e.g. a documentation/placeholder domain, an error or login page, a parked domain or a bare directory of links. Otherwise use "ok".
Reply with ONLY one JSON object with EXACTLY this structure (no other keys, no markdown):
{
  "status": "ok" | "insufficient_content",
  "reason": null | "...",
  "summary": { "page_type": "...", "offer": "...", "audience": "...", "primary_action": "...", "primary_cta_text": "..." or null, "key_points": ["...", "..."] },
  "criteria": {
    "value_proposition": { "score": <integer 0-10>, "evidence": "..." },
    "cta": { "score": <integer 0-10>, "evidence": "..." },
    "trust": { "score": <integer 0-10>, "evidence": "..." },
    "copy_specificity": { "score": <integer 0-10>, "evidence": "..." },
    "friction": { "score": <integer 0-10>, "evidence": "..." }
  },
  "issues": [
    { "title": "...", "severity": "high|medium|low", "criterion": "value_proposition|cta|trust|copy_specificity|friction", "element_id": "E<n>", "quote": "<exact text from that element>", "why_it_matters": "...", "fix": "...", "example_rewrite": "..." or null, "source": "content" }
  ]
}
"summary" and each criterion MUST be objects with exactly those keys. When status is "ok", "issues" must contain 3 to 5 items.
````

</details>

When a screenshot was analyzed, the "VISUAL OBSERVATIONS" block lists the vision model's headline/CTA reading and its observations, and elements carry `ATF` (above the fold) tags.

### 4. Corrective retry (only when validation or grounding fails)

The previous answer is appended as an assistant message, followed by:

<details>
<summary>Retry message (23 lines)</summary>

````text
Your previous answer had problems that must be fixed:
- Issue "<title>": the quote "<quote>" does not appear in E7. Quote the exact text of the element you mean.

Return the complete corrected analysis. Every quote must be an exact substring of the cited element's text as shown in the extraction.
First decide "status": use "insufficient_content" (with a "reason", an empty "issues" array and best-effort placeholders elsewhere) if this is not a page that tries to get visitors to take an action, e.g. a documentation/placeholder domain, an error or login page, a parked domain or a bare directory of links. Otherwise use "ok".
Reply with ONLY one JSON object with EXACTLY this structure (no other keys, no markdown):
{
  "status": "ok" | "insufficient_content",
  "reason": null | "...",
  "summary": { "page_type": "...", "offer": "...", "audience": "...", "primary_action": "...", "primary_cta_text": "..." or null, "key_points": ["...", "..."] },
  "criteria": {
    "value_proposition": { "score": <integer 0-10>, "evidence": "..." },
    "cta": { "score": <integer 0-10>, "evidence": "..." },
    "trust": { "score": <integer 0-10>, "evidence": "..." },
    "copy_specificity": { "score": <integer 0-10>, "evidence": "..." },
    "friction": { "score": <integer 0-10>, "evidence": "..." },
    "visual_hierarchy": { "score": <integer 0-10>, "evidence": "..." }
  },
  "issues": [
    { "title": "...", "severity": "high|medium|low", "criterion": "value_proposition|cta|trust|copy_specificity|friction|visual_hierarchy", "element_id": "E<n>", "quote": "<exact text from that element>", "why_it_matters": "...", "fix": "...", "example_rewrite": "..." or null, "source": "content|visual" }
  ]
}
"summary" and each criterion MUST be objects with exactly those keys. When status is "ok", "issues" must contain 3 to 5 items.
````

</details>
<!-- PROMPTS:END -->

---

## Limitations and trade-offs

- **Browser Rendering quota.** On the Workers Free plan, headless browser time is limited per day. When it runs out, the app falls back to raw HTML. That fallback has no screenshot and no visual pass, and it fails on sites that block non-browser clients; the result says which mode was used.
- **Latency.** An analysis takes about 25–50 s: rendering takes 10–30 s, the visual pass about 5 s, and the analysis samples about 10 s (in parallel). Progress is streamed so the wait is visible.
- **Some sites block headless browsers** (Pinhome answers HTTP 403) but allow plain requests; others block plain requests but let a real browser through. Using the browser first with a fetch fallback covers both, but a site that blocks both can't be analyzed, and the app says so.
- **Static fallback reads HTML without CSS.** Text that is normally hidden (rotating headlines, inactive tabs, carousel slides) can show up merged. The prompt tells the model not to report that as an issue, but static-mode results are clearly less reliable than browser-mode ones.
- **Desktop only.** Positions and the fold are measured at 1280×800. A mobile pass (390×844) would be the natural next step, since most ad traffic is mobile.
- **One page, as an anonymous first-time visitor.** The app doesn't log in, doesn't fill forms, and doesn't follow the CTA.
- **Visual notes are hints, not facts.** A screenshot can catch an animation mid-way (e.g. a rotating headline shown half-typed), and the fallback vision model is small. The analysis prompt tells DeepSeek to trust the extraction when the two disagree.
- **Grounding checks quotes, not judgment.** A quoted element can still be interpreted wrongly. The rubric, the median of three samples, and the "don't claim something is missing if an embed couldn't be read" rule reduce this, but don't eliminate it.
- **Structured output.** The gateway accepted `response_format: json_schema` but didn't reliably enforce it, so the shape is guaranteed by an explicit JSON skeleton at the end of the prompt plus zod validation. An unenforced schema request is still sent, with a fallback to `json_object` if the gateway rejects it.

---

## Run it locally

```bash
npm install
cp .dev.vars.example .dev.vars        # fill LLM_BASE_URL, LLM_API_KEY (any OpenAI-compatible endpoint)
npx wrangler login                    # Browser Rendering and Workers AI run remotely even in dev
npm run db:migrate:local
npm run dev                           # http://localhost:5173
npm test                              # unit tests: extractor, gate, grounding, scoring, URL guard
```

Deploy:

```bash
npx wrangler d1 create landing-analyzer      # put the id in wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put LLM_BASE_URL
npx wrangler secret put LLM_API_KEY
npm run deploy
```

`npm run docs:prompts` regenerates the prompt section of this README from `src/worker/prompts.ts`.

<details>
<summary><b>Project layout</b></summary>

```
src/worker/      Hono API + pipeline
  index.ts         routes: POST /api/analyze (NDJSON stream), GET /api/analyses/:id
  analyze.ts       orchestration, sampling, retry
  render.ts        headless browser, positions, iframe/shadow-DOM text, screenshots
  fetchStatic.ts   fallback HTTP fetch
  extract.ts       HTML → page model (E1…En)
  gate.ts          "can't read / too little content" checks
  prompts.ts       every prompt sent to an LLM
  llm.ts           LLM clients + logging of every call
  grounding.ts     quote verification
  scoring.ts       weighted score + median across samples
src/react-app/   UI (React + Tailwind)
  components/Results.tsx      result page layout
  components/IssueList.tsx    issue cards; ElementCrop.tsx crops the screenshot around an element
  components/Screenshot.tsx   page viewer; ShotCanvas.tsx draws markers/spotlight; Lightbox.tsx full-size view
src/shared/      zod schemas and API types shared by worker and UI
migrations/      D1 schema
test/            vitest unit tests + HTML fixture
```

</details>
