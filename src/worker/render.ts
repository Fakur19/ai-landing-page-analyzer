import puppeteer from "@cloudflare/puppeteer";
import { AnalysisError } from "./errors";
import { FOLD_PX } from "./extract";

export interface RenderedPage {
  html: string;
  finalUrl: string;
  status: number | null;
  /** Above-the-fold screenshot (1280×800), sent to the vision model. */
  viewportJpegBase64: string;
  /** Full-page screenshot (capped height), shown in the UI with issue markers. */
  fullJpegBase64: string;
  fullHeight: number;
}

export const VIEWPORT = { width: 1280, height: FOLD_PX };
const MAX_FULL_HEIGHT = 5000;
const MAX_STORED_SCREENSHOT_B64 = 1_700_000;

// Runs inside the page. Kept as a string so the Worker bundle doesn't need DOM types.
const SCROLL_SCRIPT = `(async () => {
  const step = Math.max(400, window.innerHeight * 0.8);
  const max = Math.min(document.documentElement.scrollHeight, 12000);
  for (let y = 0; y < max; y += step) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); }
  window.scrollTo(0, 0);
  await new Promise(r => setTimeout(r, 400));
})()`;

// Remove fixed cookie/consent overlays so they don't cover the screenshot or pollute the text.
const FREEZE_ANIMATIONS_SCRIPT = `(() => {
  const s = document.createElement("style");
  s.textContent = "*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important}";
  document.head.appendChild(s);
  return true;
})()`;

const DISMISS_OVERLAYS_SCRIPT = `(() => {
  const re = /cookie|consent|gdpr|onetrust|cookiebot|usercentrics|cc-window|trustarc/i;
  for (const el of Array.from(document.querySelectorAll('body *'))) {
    const s = getComputedStyle(el);
    if ((s.position === 'fixed' || s.position === 'sticky') && re.test((el.id || '') + ' ' + (el.className && el.className.toString ? el.className.toString() : '')) && /cookie|consent|privacy/i.test(el.textContent || '')) el.remove();
  }
  document.documentElement.style.overflow = ''; document.body && (document.body.style.overflow = '');
})()`;

// Stamp every element with its position (page coordinates) and visibility, so the extractor can
// map LLM-cited element IDs back onto the screenshot.
const ANNOTATE_SCRIPT = `(() => {
  const SKIP = new Set(['STYLE', 'SCRIPT', 'TEMPLATE', 'SVG', 'svg', 'NOSCRIPT']);
  // Visible text of a shadow root: skip <style>/<script>, keep word boundaries, recurse into nested shadow roots.
  const shadowText = (root) => {
    const out = [];
    const walk = (node) => {
      for (const c of Array.from(node.childNodes)) {
        if (c.nodeType === 3) out.push(c.textContent);
        else if (c.nodeType === 1 && !SKIP.has(c.tagName)) { out.push(' '); walk(c); if (c.shadowRoot) walk(c.shadowRoot); out.push(' '); }
      }
    };
    walk(root);
    return out.join('').replace(/\\s+/g, ' ').trim();
  };
  const sx = window.scrollX, sy = window.scrollY;
  for (const el of Array.from(document.body ? document.body.querySelectorAll('*') : [])) {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') { el.setAttribute('data-lpa-hidden', '1'); continue; }
    const r = el.getBoundingClientRect();
    if (s.position === 'absolute' && r.width <= 1 && r.height <= 1 && el.children.length === 0) { el.setAttribute('data-lpa-hidden', '1'); continue; }
    el.setAttribute('data-lpa-rect', [Math.round(r.left + sx), Math.round(r.top + sy), Math.round(r.width), Math.round(r.height)].join(','));
    // Web components: their (open) shadow DOM is not part of page.content(), so copy its visible text.
    if (el.shadowRoot) {
      const t = shadowText(el.shadowRoot);
      if (t) el.setAttribute('data-lpa-shadow-text', t.slice(0, 1500));
    }
  }
  return Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);
})()`;

export async function renderWithBrowser(env: Env, url: URL): Promise<RenderedPage> {
  const browser = await puppeteer.launch(env.BROWSER);
  try {
    const page = await browser.newPage();
    await page.setViewport(VIEWPORT);
    await page.setExtraHTTPHeaders({ "Accept-Language": "en-US,en;q=0.9,id;q=0.8" });

    let status: number | null = null;
    try {
      const res = await page.goto(url.toString(), { waitUntil: "domcontentloaded", timeout: 25_000 });
      status = res?.status() ?? null;
    } catch (err) {
      throw new AnalysisError("unreachable", "We couldn't load that page. Check the URL and that the site is online.", String(err));
    }
    if (status === 401 || status === 403 || status === 429) {
      throw new AnalysisError("blocked", `The site refused our request (HTTP ${status}). It may block automated visitors or require a login.`);
    }
    if (status !== null && status >= 400) {
      throw new AnalysisError("http_error", `The page returned an error (HTTP ${status}), so there is nothing to analyze.`);
    }

    await page.waitForNetworkIdle({ idleTime: 600, timeout: 8_000 }).catch(() => {});
    await page.evaluate(SCROLL_SCRIPT).catch(() => {});
    await page.waitForNetworkIdle({ idleTime: 400, timeout: 4_000 }).catch(() => {});
    await page.evaluate(DISMISS_OVERLAYS_SCRIPT).catch(() => {});

    const docHeight = Number(await page.evaluate(ANNOTATE_SCRIPT)) || VIEWPORT.height;
    await captureFrameText(page);
    const html = await page.content();
    const finalUrl = page.url();

    const viewportJpegBase64 = (await page.screenshot({ type: "jpeg", quality: 70, encoding: "base64" })) as string;
    // A beyond-viewport capture briefly resizes the page, which restarts entrance animations on some
    // themes (e.g. a Shopify slideshow hid its hero text). Finish every animation/transition instantly
    // so the full-page shot shows the settled page, like the viewport shot above.
    await page.evaluate(FREEZE_ANIMATIONS_SCRIPT).catch(() => {});
    const fullHeight = Math.min(Math.max(docHeight, VIEWPORT.height), MAX_FULL_HEIGHT);
    let fullJpegBase64 = viewportJpegBase64;
    const fullShot = async (quality: number) =>
      (await page.screenshot({
        type: "jpeg",
        quality,
        encoding: "base64",
        clip: { x: 0, y: 0, width: VIEWPORT.width, height: fullHeight },
        captureBeyondViewport: true,
      })) as string;
    try {
      // Sharp enough for the zoomed-in element crops in the UI; fall back to a smaller file if it
      // wouldn't fit in a D1 row (see db.ts saveSuccess).
      fullJpegBase64 = await fullShot(72);
      if (fullJpegBase64.length > MAX_STORED_SCREENSHOT_B64) fullJpegBase64 = await fullShot(50);
    } catch {
      // keep the viewport shot
    }

    return {
      html,
      finalUrl,
      status,
      viewportJpegBase64,
      fullJpegBase64,
      fullHeight: fullJpegBase64 === viewportJpegBase64 ? VIEWPORT.height : fullHeight,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

/**
 * Third-party widgets (review badges, booking forms, chat) often live in iframes, whose content is not
 * part of page.content(). Read each frame's text (cross-origin frames included, via CDP) and stamp it on
 * the <iframe> element so the extractor can show it to the LLM instead of the page looking proof-less.
 */
async function captureFrameText(page: Awaited<ReturnType<Awaited<ReturnType<typeof puppeteer.launch>>["newPage"]>>): Promise<void> {
  const frames = page.frames().filter((f) => f !== page.mainFrame()).slice(0, 12);
  await Promise.all(
    frames.map(async (frame) => {
      try {
        const text = await Promise.race([
          frame.evaluate("(document.body ? document.body.innerText : '').replace(/\\s+/g, ' ').trim().slice(0, 1500)") as Promise<string>,
          new Promise<string>((resolve) => setTimeout(() => resolve(""), 2500)),
        ]);
        const handle = await frame.frameElement();
        if (!handle) return;
        let host = "";
        try {
          host = new URL(frame.url()).hostname;
        } catch {
          /* about:blank etc. */
        }
        // A real function (not a string) so puppeteer passes the element as the first argument.
        const stamp = (el: { setAttribute(n: string, v: string): void }, t: string, h: string) => {
          el.setAttribute("data-lpa-frame-text", t);
          el.setAttribute("data-lpa-frame-host", h);
        };
        await handle.evaluate(stamp as never, text ?? "", host);
        await handle.dispose();
      } catch {
        // detached / blocked frame: ignore
      }
    }),
  );
}
