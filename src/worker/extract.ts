import { parseHTML } from "linkedom";
import type { PageStats, Rect } from "../shared/schema";

/**
 * Turns raw HTML into a compact, ordered "page model": every meaningful element gets a stable ID
 * (E1, E2, …) so the LLM can point at exact parts of the page and we can verify what it quotes.
 *
 * The same extractor runs for both render modes. In browser mode the HTML was annotated inside
 * the headless browser with `data-lpa-rect` (x,y,w,h in page pixels) and `data-lpa-hidden`.
 */

// Minimal DOM surface used here (the Worker tsconfig has no DOM lib; linkedom implements these).
interface DNode {
  nodeType: number;
  textContent: string | null;
}
interface DEl extends DNode {
  tagName: string;
  parentElement: DEl | null;
  childNodes: ArrayLike<DNode>;
  children: ArrayLike<DEl>;
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
  cloneNode(deep: boolean): DEl;
  querySelector(sel: string): DEl | null;
  querySelectorAll(sel: string): ArrayLike<DEl>;
  closest(sel: string): DEl | null;
  matches(sel: string): boolean;
  remove(): void;
}
interface DDoc {
  documentElement: DEl | null;
  body: DEl | null;
  querySelector(sel: string): DEl | null;
  querySelectorAll(sel: string): ArrayLike<DEl>;
}

export type ElementKind = "heading" | "text" | "cta" | "links" | "nav" | "form" | "image" | "embed" | "footer";
export type Region = "header" | "main" | "aside" | "footer" | "nav";

export interface PageElement {
  id: string;
  kind: ElementKind;
  tag: string;
  text: string; // normalised visible text; LLM quotes are verified against this
  href?: string;
  detail?: string; // extra info (form fields, link list, …)
  region: Region;
  rect: Rect | null;
  aboveFold: boolean | null;
  repeats: number; // identical CTAs are merged and counted
}

export interface PageModel {
  requestedUrl: string;
  finalUrl: string;
  renderMode: "browser" | "static";
  title: string;
  metaDescription: string;
  lang: string;
  elements: PageElement[];
  stats: PageStats;
  /** All visible text joined; used for bot-wall detection. */
  fullText: string;
  scriptCount: number;
}

export const FOLD_PX = 800;

const SKIP_TAGS = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "IFRAME", "CANVAS", "OBJECT", "EMBED",
  "VIDEO", "AUDIO", "HEAD", "META", "LINK", "MAP", "DIALOG",
]);
const BLOCK_SELECTOR =
  "address,article,aside,blockquote,dd,details,div,dl,dt,fieldset,figcaption,figure,footer,form,h1,h2,h3,h4,h5,h6,header,hgroup,li,main,nav,ol,p,pre,section,summary,table,tbody,thead,tfoot,tr,td,th,ul";
const SPECIAL_INLINE_SELECTOR = "a,button,input,img,select,textarea";
// Matched as whole tokens: a bare /truste|cmp-/ also hit real content like class="trusted-partners".
const CONSENT_RE = /(^|[\s_#-])(cookies?|consent|gdpr|onetrust|cookiebot|usercentrics|cc-window|truste|trustarc|cmplz|cmp)([\s_-]|$)/i;
const CONSENT_TEXT_RE = /cookie|consent|privacy|gdpr|personal data|data protection/i;
const SR_ONLY_RE = /(^|\s)(sr-only|visually-hidden|screen-reader-text|screenreader|hidden|d-none|is-hidden)(\s|$)/i;
const CTA_CLASS_RE = /(^|[\s_-])(btn|button|cta)([\s_-]|$)/i;
const ACTION_TEXT_RE =
  /^(get|start|try|book|buy|sign\s?up|sign\s?in|log\s?in|join|subscribe|download|request|schedule|claim|order|shop|contact|register|apply|call|chat|whatsapp|talk|reserve|enroll|donate|add to (cart|bag)|free trial|see (plans|pricing)|view (plans|pricing)|learn more|hubungi|daftar|beli|pesan|coba|mulai|konsultasi|dapatkan|gabung|lihat)/i;
const CONTACT_HREF_RE = /^(tel:|mailto:|sms:)|wa\.me|api\.whatsapp\.com|whatsapp:\/\//i;
const NON_CTA_BUTTON_RE =
  /^(menu|close|open|toggle|search|next|previous|prev|×|x|☰|play|pause|(play|pause|mute|unmute|stop) (video|animation|slideshow)|(previous|next) slide|go to slide \d+|accept( all)?|reject( all)?|ok|got it)$/i;

const MAX_TEXT = 1500;

export function normalizeText(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function wordCount(s: string): number {
  const m = s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return m ? m.length : 0;
}

function parseRect(el: DEl): Rect | null {
  const v = el.getAttribute("data-lpa-rect");
  if (!v) return null;
  const [x, y, w, h] = v.split(",").map(Number);
  if ([x, y, w, h].some((n) => !Number.isFinite(n))) return null;
  return { x, y, w, h };
}

function isHidden(el: DEl): boolean {
  if (el.getAttribute("data-lpa-hidden") === "1") return true;
  if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true") return true;
  const style = (el.getAttribute("style") ?? "").replace(/\s/g, "").toLowerCase();
  if (style.includes("display:none") || style.includes("visibility:hidden")) return true;
  const cls = el.getAttribute("class") ?? "";
  if (SR_ONLY_RE.test(cls)) return true;
  if (el.tagName === "INPUT" && (el.getAttribute("type") ?? "").toLowerCase() === "hidden") return true;
  return false;
}

function isConsentBanner(el: DEl): boolean {
  if (el.tagName === "BODY" || el.tagName === "MAIN") return false;
  const idc = `${el.getAttribute("id") ?? ""} ${el.getAttribute("class") ?? ""} ${el.getAttribute("aria-label") ?? ""}`;
  if (!CONSENT_RE.test(idc)) return false;
  // Only drop it if it actually talks about cookies/consent and is banner-sized.
  const text = (el.textContent ?? "").slice(0, 3000);
  return CONSENT_TEXT_RE.test(text) && wordCount(text) < 250;
}

function regionOf(el: DEl): Region {
  for (let cur: DEl | null = el; cur; cur = cur.parentElement) {
    const tag = cur.tagName;
    const role = cur.getAttribute("role");
    if (tag === "FOOTER" || role === "contentinfo") return "footer";
    if (tag === "NAV" || role === "navigation") return "nav";
    if (tag === "ASIDE" || role === "complementary") return "aside";
    if (tag === "HEADER" || role === "banner") {
      // <header> inside an article/section is a section header, not the site header
      const inner = cur.parentElement?.closest("article,section,main");
      if (!inner) return "header";
    }
  }
  return "main";
}

// Tags whose boundaries separate words visually (textContent would glue "Buy domain" + "Register" into "Buy domainRegister").
const SPACED_TAGS =
  /^(A|ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|BR|BUTTON|DD|DIV|DL|DT|FIELDSET|FIGCAPTION|FIGURE|FOOTER|FORM|H[1-6]|HEADER|HR|LI|MAIN|NAV|OL|P|PRE|SECTION|SUMMARY|TABLE|TD|TH|TR|UL|IMG|INPUT|LABEL|OPTION|SELECT|TEXTAREA)$/;

function collectText(node: DNode, out: string[]): void {
  if (node.nodeType === 3) {
    out.push(node.textContent ?? "");
    return;
  }
  if (node.nodeType !== 1) return;
  const el = node as DEl;
  if (SKIP_TAGS.has(el.tagName) || isHidden(el)) return;
  const spaced = SPACED_TAGS.test(el.tagName);
  if (spaced) out.push(" ");
  for (const child of Array.from(el.childNodes)) collectText(child, out);
  if (spaced) out.push(" ");
}

/** Visible text of an element (hidden/script descendants excluded, word boundaries kept). */
function visibleText(el: DEl): string {
  const out: string[] = [];
  for (const child of Array.from(el.childNodes)) collectText(child, out);
  return normalizeText(out.join("")).slice(0, MAX_TEXT);
}

function buttonLabel(el: DEl): string {
  if (el.tagName === "INPUT") return normalizeText(el.getAttribute("value") ?? "");
  const t = visibleText(el);
  if (t) return t;
  return normalizeText(el.getAttribute("aria-label") ?? el.getAttribute("title") ?? "");
}

function isCta(el: DEl): boolean {
  const tag = el.tagName;
  if (tag === "BUTTON" || (tag === "INPUT" && /^(submit|button)$/i.test(el.getAttribute("type") ?? ""))) {
    const label = buttonLabel(el);
    if (label.length <= 1 || NON_CTA_BUTTON_RE.test(label) || el.hasAttribute("aria-expanded")) return false;
    // Plain buttons in the site header/nav are usually menu toggles, not calls to action.
    const region = regionOf(el);
    if ((region === "nav" || region === "header") && !ACTION_TEXT_RE.test(label) && !CTA_CLASS_RE.test(el.getAttribute("class") ?? "")) return false;
    return true;
  }
  if (tag !== "A") return false;
  const href = el.getAttribute("href") ?? "";
  const label = buttonLabel(el);
  if (!label || label.length > 60) return false;
  if (el.getAttribute("role") === "button") return true;
  if (CONTACT_HREF_RE.test(href)) return true;
  if (CTA_CLASS_RE.test(el.getAttribute("class") ?? "")) return true;
  return ACTION_TEXT_RE.test(label) && wordCount(label) <= 6;
}

function shortHref(href: string | null, base: string): string | undefined {
  if (!href || href.startsWith("javascript:")) return undefined;
  if (href.startsWith("#")) return href.length > 1 ? href : undefined;
  try {
    const u = new URL(href, base);
    const b = new URL(base);
    if (u.protocol === "tel:" || u.protocol === "mailto:") return href;
    return u.host === b.host ? u.pathname + u.search : u.toString();
  } catch {
    return undefined;
  }
}

function fieldLabel(doc: DDoc, f: DEl): string {
  const id = f.getAttribute("id");
  if (id) {
    const lab = doc.querySelector(`label[for="${id.replace(/"/g, '\\"')}"]`);
    if (lab) {
      const t = normalizeText(lab.textContent ?? "");
      if (t) return t;
    }
  }
  const wrapping = f.closest("label");
  if (wrapping) {
    const t = normalizeText(wrapping.textContent ?? "");
    if (t) return t;
  }
  if (f.tagName === "SELECT") {
    const first = normalizeText(f.querySelector("option")?.textContent ?? "");
    if (first) return `${first} (dropdown)`;
  }
  return normalizeText(
    f.getAttribute("aria-label") ?? f.getAttribute("placeholder") ?? f.getAttribute("name") ?? f.tagName.toLowerCase(),
  );
}

export function extractPage(
  html: string,
  opts: { requestedUrl: string; finalUrl: string; renderMode: "browser" | "static" },
): PageModel {
  let { document } = parseHTML(html) as unknown as { document: DDoc };
  if (document.documentElement?.tagName !== "HTML") {
    // linkedom needs an <html> root; HTML5 allows omitting it.
    ({ document } = parseHTML(`<html>${html.replace(/<!doctype[^>]*>/i, "")}</html>`) as unknown as { document: DDoc });
  }
  const base = opts.finalUrl;
  const elements: PageElement[] = [];
  const seen = new Map<string, PageElement>();
  let counter = 0;
  let images = 0;
  let imagesMissingAlt = 0;

  const title = normalizeText(document.querySelector("title")?.textContent ?? "");
  const metaDescription = normalizeText(
    document.querySelector('meta[name="description" i]')?.getAttribute("content") ??
      document.querySelector('meta[property="og:description"]')?.getAttribute("content") ??
      "",
  );
  const lang = document.documentElement?.getAttribute("lang") ?? "";
  const scriptCount = document.querySelectorAll("script").length;

  const push = (el: DEl, kind: ElementKind, text: string, extra: Partial<PageElement> = {}) => {
    text = normalizeText(text);
    if (!text) return;
    if (/^skip to (the )?(main )?(content|navigation)$/i.test(text)) return; // accessibility skip links
    const region = extra.region ?? regionOf(el);
    const key = `${kind}|${text.toLowerCase()}`;
    const prev = seen.get(key);
    if (prev && kind !== "form") {
      prev.repeats += 1; // responsive duplicates or repeated CTAs
      return;
    }
    const rect = parseRect(el);
    const pe: PageElement = {
      id: `E${++counter}`,
      kind,
      tag: el.tagName.toLowerCase(),
      text,
      region,
      rect,
      aboveFold: opts.renderMode === "browser" ? (rect ? rect.y < FOLD_PX && rect.h > 0 : null) : null,
      repeats: 1,
      ...extra,
    };
    elements.push(pe);
    seen.set(key, pe);
  };

  const emitForm = (form: DEl) => {
    const fields = Array.from(form.querySelectorAll("input,select,textarea")).filter((f) => {
      // Custom dropdown libraries hide the native <select> and draw their own widget, so count it anyway.
      // (Only the select itself may be hidden; if its container is hidden too, the whole field is.)
      if (f.tagName === "SELECT") return !f.parentElement?.closest("[data-lpa-hidden]") && !(f.parentElement && isHidden(f.parentElement));
      if (isHidden(f) || f.closest("[data-lpa-hidden]")) return false;
      const t = (f.getAttribute("type") ?? "text").toLowerCase();
      return !["hidden", "submit", "button", "image", "reset"].includes(t);
    });
    // The submit button is usually the last button in the form (earlier ones are often tabs/toggles).
    const submitCandidates = Array.from(form.querySelectorAll('button[type="submit"],input[type="submit"],button:not([type])')).filter(
      (b) => !isHidden(b) && !b.closest("[data-lpa-hidden]"),
    );
    const submitEl = submitCandidates[submitCandidates.length - 1];
    const submit = submitEl ? buttonLabel(submitEl) : "";
    // Custom widgets (styled dropdowns, pickers) expose ARIA roles instead of native inputs.
    const customControls = Array.from(
      form.querySelectorAll('[role="combobox"],[role="listbox"],[role="textbox"],[role="searchbox"],[role="spinbutton"],[role="radiogroup"]'),
    ).filter((c) => !isHidden(c) && !c.closest("[data-lpa-hidden]"));
    const fieldCount = fields.length + customControls.length;
    const isSearch =
      fields.length === 1 &&
      (/(^|\s)(search)/i.test(fields[0].getAttribute("type") ?? "") || /^(q|s|search|query)$/i.test(fields[0].getAttribute("name") ?? ""));
    const labels = fields.map((f) => `${fieldLabel(document, f).slice(0, 40)}${f.hasAttribute("required") ? "*" : ""}`);
    // Also keep the form's own visible text (options, toggles, helper copy), which custom widgets render as plain elements.
    const visible = visibleText(form).slice(0, 400);
    if (fieldCount === 0 && !submit && !visible) return;
    const text = [visible || labels.join(", "), submit && !visible.includes(submit) ? submit : ""].filter(Boolean).join(" | ");
    const fieldList = labels.length ? ` (${labels.join(", ").slice(0, 200)})` : "";
    push(form, "form", text, {
      detail: `${isSearch ? "search form" : "form"}; ${fieldCount} visible field(s)${fieldList}${submit ? `; submit button "${submit}"` : ""}`,
    });
  };

  const emitLinkGroup = (container: DEl, kind: "nav" | "footer") => {
    // CTAs inside navigation/footer still count as CTAs
    for (const a of Array.from(container.querySelectorAll("a,button"))) {
      if (!isHidden(a) && !a.closest("[data-lpa-hidden]") && isCta(a) && (kind === "nav" ? true : CONTACT_HREF_RE.test(a.getAttribute("href") ?? ""))) {
        push(a, "cta", buttonLabel(a), { href: shortHref(a.getAttribute("href"), base) });
      }
    }
    const links = Array.from(container.querySelectorAll("a"))
      .filter((a) => !isHidden(a) && !a.closest("[data-lpa-hidden]"))
      .map((a) => buttonLabel(a))
      .filter(Boolean);
    if (kind === "nav") {
      if (links.length) push(container, "nav", links.slice(0, 25).join(" · "), { region: "nav", detail: `${links.length} links` });
    } else {
      const text = visibleText(container).slice(0, 600);
      push(container, "footer", text, { region: "footer", detail: `${links.length} links` });
    }
  };

  const emitEmbed = (frame: DEl) => {
    const host = frame.getAttribute("data-lpa-frame-host") || hostOf(frame.getAttribute("src"));
    if (!host || /doubleclick|googletagmanager|google-analytics|facebook\.com\/tr|recaptcha|hotjar|stripe\.network/i.test(host)) return;
    const rect = parseRect(frame);
    if (rect && (rect.w < 20 || rect.h < 20)) return; // tracking pixels
    const text = frame.getAttribute("data-lpa-frame-text") || "";
    const title = normalizeText(frame.getAttribute("title") ?? "");
    push(frame, "embed", text || title || `(content not readable)`, {
      detail: `iframe from ${host}${text ? "" : " (its content could not be read)"}`,
    });
  };

  const emitInlineSpecials = (el: DEl) => {
    for (const s of Array.from(el.querySelectorAll(SPECIAL_INLINE_SELECTOR))) {
      if (isHidden(s) || s.closest("[data-lpa-hidden]")) continue;
      handleSpecial(s);
    }
  };

  const handleSpecial = (el: DEl): boolean => {
    if (el.tagName === "IMG") {
      images++;
      const alt = el.getAttribute("alt");
      if (alt === null) imagesMissingAlt++;
      else if (normalizeText(alt).length >= 4 && regionOf(el) !== "footer") push(el, "image", alt);
      return true;
    }
    if (isCta(el)) {
      push(el, "cta", buttonLabel(el), { href: shortHref(el.getAttribute("href"), base) });
      return true;
    }
    return false;
  };

  const visit = (el: DEl) => {
    if (isHidden(el) || isConsentBanner(el)) return;
    const tag = el.tagName;
    if (tag === "IFRAME") return emitEmbed(el);
    if (SKIP_TAGS.has(tag)) return;
    const shadowText = el.getAttribute("data-lpa-shadow-text");
    if (shadowText) push(el, "embed", shadowText, { detail: `web component <${tag.toLowerCase()}>` });

    if (tag === "NAV" || el.getAttribute("role") === "navigation") return emitLinkGroup(el, "nav");
    if (tag === "FOOTER" || el.getAttribute("role") === "contentinfo") return emitLinkGroup(el, "footer");
    if (/^H[1-6]$/.test(tag)) return push(el, "heading", visibleText(el));
    if (tag === "FORM") {
      emitForm(el);
      // headings/text inside a form (e.g. "Get your free quote") are still useful
      for (const c of Array.from(el.querySelectorAll("h1,h2,h3,h4,p"))) {
        if (!isHidden(c)) push(c, /^H/.test(c.tagName) ? "heading" : "text", visibleText(c));
      }
      return;
    }
    if (handleSpecial(el)) return;

    const hasBlockChild = el.querySelector(BLOCK_SELECTOR) !== null;
    if (!hasBlockChild) {
      // Leaf block: emit its text, then any CTAs/images inside it.
      const specials = Array.from(el.querySelectorAll(SPECIAL_INLINE_SELECTOR)).filter((s) => !isHidden(s));
      const ctaTexts = specials.filter(isCta).map(buttonLabel);
      let text = visibleText(el);
      for (const t of ctaTexts) text = text.replace(t, " ");
      if (wordCount(text) > 0) push(el, "text", text);
      emitInlineSpecials(el);
      return;
    }

    // Container: capture loose text directly inside it, then recurse.
    let loose = "";
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType === 3) loose += ` ${node.textContent ?? ""}`;
    }
    if (wordCount(loose) >= 2) push(el, "text", loose);
    for (const child of Array.from(el.children)) {
      if (child.matches(BLOCK_SELECTOR) || child.querySelector(BLOCK_SELECTOR)) visit(child);
      else if (/^(A|BUTTON|INPUT|IMG|SELECT|TEXTAREA)$/.test(child.tagName)) {
        if (!isHidden(child)) handleSpecial(child) || (child.tagName === "A" && push(child, "text", visibleText(child)));
      } else visit(child);
    }
  };

  if (document.body) visit(document.body);
  const merged = mergeLinkRuns(elements);
  elements.length = 0;
  elements.push(...merged);

  const contentEls = elements.filter((e) => e.kind !== "nav" && e.kind !== "footer" && e.kind !== "links");
  const ctas = elements.filter((e) => e.kind === "cta");
  const forms = elements.filter((e) => e.kind === "form" && !e.detail?.startsWith("search"));
  const fullText = elements.map((e) => e.text).join("\n");

  const stats: PageStats = {
    title,
    word_count: contentEls.reduce((n, e) => n + (e.kind === "image" ? 0 : wordCount(e.text)), 0),
    h1: elements.filter((e) => e.tag === "h1").map((e) => e.text),
    cta_count: ctas.reduce((n, e) => n + e.repeats, 0),
    cta_above_fold: opts.renderMode === "browser" ? ctas.filter((e) => e.aboveFold).length : null,
    form_count: forms.length,
    max_form_fields: forms.reduce((m, f) => Math.max(m, Number(f.detail?.match(/(\d+) visible/)?.[1] ?? 0)), 0),
    nav_links: elements.filter((e) => e.kind === "nav").reduce((n, e) => n + Number(e.detail?.match(/\d+/)?.[0] ?? 0), 0),
    images,
    images_missing_alt: imagesMissingAlt,
    has_meta_description: metaDescription.length > 0,
  };

  return {
    requestedUrl: opts.requestedUrl,
    finalUrl: opts.finalUrl,
    renderMode: opts.renderMode,
    title,
    metaDescription,
    lang,
    elements,
    stats,
    fullText,
    scriptCount,
  };
}

function unionRect(rects: Array<Rect | null>): Rect | null {
  const rs = rects.filter((r): r is Rect => r !== null && r.w > 0 && r.h > 0);
  if (!rs.length) return null;
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
}

/**
 * A long run of consecutive "CTA" links without action wording (e.g. a grid of example projects or
 * a category list) is a link list, not a set of calls to action. Merge it into one element and
 * renumber IDs so they stay sequential.
 */
function mergeLinkRuns(elements: PageElement[]): PageElement[] {
  const isPlainLink = (e: PageElement) =>
    e.kind === "cta" && e.tag === "a" && e.repeats === 1 && !ACTION_TEXT_RE.test(e.text) && !CONTACT_HREF_RE.test(e.href ?? "");
  const out: PageElement[] = [];
  let i = 0;
  while (i < elements.length) {
    let j = i;
    while (j < elements.length && isPlainLink(elements[j])) j++;
    if (j - i >= 6) {
      const group = elements.slice(i, j);
      const rect = unionRect(group.map((g) => g.rect));
      out.push({
        ...group[0],
        kind: "links",
        text: group.map((g) => g.text).join(" · ").slice(0, MAX_TEXT),
        href: undefined,
        detail: `${group.length} links`,
        rect,
        aboveFold: group[0].aboveFold === null ? null : group.some((g) => g.aboveFold),
      });
      i = j;
    } else {
      const end = Math.max(j, i + 1);
      out.push(...elements.slice(i, end));
      i = end;
    }
  }
  out.forEach((e, idx) => (e.id = `E${idx + 1}`));
  return out;
}

function hostOf(src: string | null): string {
  if (!src) return "";
  try {
    return new URL(src, "https://x.invalid").hostname.replace(/^x\.invalid$/, "");
  } catch {
    return "";
  }
}
