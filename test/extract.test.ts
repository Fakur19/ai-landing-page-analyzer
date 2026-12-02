import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractPage } from "../src/worker/extract";
import { renderElements } from "../src/worker/prompts";

const html = readFileSync(new URL("./fixtures/landing.html", import.meta.url), "utf8");
const model = extractPage(html, { requestedUrl: "https://acme.test/", finalUrl: "https://acme.test/", renderMode: "static" });
const texts = model.elements.map((e) => e.text);

describe("extractPage", () => {
  it("reads title and meta description", () => {
    expect(model.title).toContain("Acme Plumbing");
    expect(model.metaDescription).toBe("Fast, licensed plumbers in Austin. Call now.");
  });

  it("assigns sequential element ids", () => {
    model.elements.forEach((e, i) => expect(e.id).toBe(`E${i + 1}`));
  });

  it("extracts headings, text, CTAs, forms and nav", () => {
    expect(model.stats.h1).toEqual(["Emergency plumbing in Austin, fixed in 60 minutes"]);
    expect(texts).toContain("Over 4,000 jobs completed since 2012");
    expect(texts).toContain("Fast response guaranteed");
    const ctas = model.elements.filter((e) => e.kind === "cta");
    expect(ctas.map((c) => c.text)).toEqual(expect.arrayContaining(["Get a free quote", "Call (512) 555-0100"]));
    expect(ctas.find((c) => c.text === "Get a free quote")!.repeats).toBe(2); // nav + hero merged
    const form = model.elements.find((e) => e.kind === "form")!;
    expect(form.detail).toContain("4 visible field(s) (Full name*, Email*, Phone number, Describe the problem)");
    expect(form.text).toContain("Full name");
    expect(form.text).toContain("Send my request");
    const nav = model.elements.find((e) => e.kind === "nav")!;
    expect(nav.text).toContain("Services");
  });

  it("skips hidden content, scripts and cookie banners", () => {
    const all = texts.join(" ");
    expect(all).not.toContain("Screen reader only");
    expect(all).not.toContain("We use cookies");
    expect(all).not.toContain("window.x");
    expect(model.elements.filter((e) => e.kind === "nav")).toHaveLength(1);
  });

  it("collapses the footer and computes stats", () => {
    expect(model.elements.at(-1)!.kind).toBe("footer");
    expect(model.stats.form_count).toBe(1);
    expect(model.stats.max_form_fields).toBe(4);
    expect(model.stats.nav_links).toBe(5);
    expect(model.stats.cta_above_fold).toBeNull();
  });

  it("uses browser-measured positions when present", () => {
    const annotated = html.replace("<h1>", '<h1 data-lpa-rect="10,200,600,80">').replace(
      '<blockquote>',
      '<blockquote data-lpa-rect="10,1900,600,80">',
    ).replace('<p>Licensed', '<p data-lpa-hidden="1">Licensed');
    const m = extractPage(annotated, { requestedUrl: "https://acme.test/", finalUrl: "https://acme.test/", renderMode: "browser" });
    const h1 = m.elements.find((e) => e.tag === "h1")!;
    expect(h1.rect).toEqual({ x: 10, y: 200, w: 600, h: 80 });
    expect(h1.aboveFold).toBe(true);
    expect(m.elements.find((e) => e.tag === "blockquote")!.aboveFold).toBe(false);
    expect(m.elements.some((e) => e.text.startsWith("Licensed"))).toBe(false);
  });

  it("renders a compact prompt outline", () => {
    const { text } = renderElements(model);
    expect(text).toMatch(/\[E\d+ H1\] "Emergency plumbing/);
    expect(text).toMatch(/\[E\d+ CTA a ×2 in nav\] "Get a free quote" → \/quote/);
  });
});

describe("embeds", () => {
  it("surfaces iframe and web-component text captured in the browser", () => {
    const m = extractPage(
      `<html><body><h1>Deals</h1>
        <iframe src="https://widget.feefo.com/x" data-lpa-rect="0,900,400,200" data-lpa-frame-host="widget.feefo.com" data-lpa-frame-text="5.0 Exceptional 214 reviews"></iframe>
        <iframe src="https://www.googletagmanager.com/ns.html" width="0" height="0"></iframe>
        <iframe src="https://www.youtube.com/embed/abc" title="How leasing works"></iframe>
        <trust-badge data-lpa-shadow-text="Rated 4.9 by 1,200 customers"></trust-badge>
      </body></html>`,
      { requestedUrl: "https://x.test", finalUrl: "https://x.test", renderMode: "browser" },
    );
    const embeds = m.elements.filter((e) => e.kind === "embed");
    expect(embeds.map((e) => e.text)).toEqual(["5.0 Exceptional 214 reviews", "How leasing works", "Rated 4.9 by 1,200 customers"]);
    expect(embeds[0].detail).toBe("iframe from widget.feefo.com");
    expect(embeds[1].detail).toContain("could not be read");
  });
});

describe("forms", () => {
  it("counts native selects hidden by custom dropdown widgets", () => {
    const m = extractPage(
      `<html><body><form>
        <select style="display:none" name="make"><option>All makes</option><option>BMW</option></select>
        <div class="custom-select">All makes</div>
        <input type="text" name="website" style="display:none">
        <button>I want a car</button>
      </form></body></html>`,
      { requestedUrl: "https://x.test", finalUrl: "https://x.test", renderMode: "static" },
    );
    const form = m.elements.find((e) => e.kind === "form")!;
    expect(form.detail).toContain("1 visible field(s) (All makes (dropdown))");
  });
});

describe("custom form widgets", () => {
  it("keeps visible form text, counts ARIA controls and uses the last button as submit", () => {
    const m = extractPage(
      `<html><body><form>
        <button>I want a car</button><button>I want a van</button>
        <div role="combobox">All makes</div><div role="combobox">Any budget</div>
        <button>Get deals</button>
      </form></body></html>`,
      { requestedUrl: "https://x.test", finalUrl: "https://x.test", renderMode: "static" },
    );
    const form = m.elements.find((e) => e.kind === "form")!;
    expect(form.detail).toBe('form; 2 visible field(s); submit button "Get deals"');
    expect(form.text).toContain("All makes");
    expect(form.text).toContain("Any budget");
  });
});

describe("consent banners", () => {
  it("drops real cookie banners but keeps content whose class merely looks similar", () => {
    const m = extractPage(
      `<html><body>
        <div class="cookie-notice"><p>We use cookies. See our privacy policy.</p></div>
        <div class="trusted-partners"><h2>Our trusted partners</h2><p>BMW, Audi and Kia supply our stock directly.</p></div>
      </body></html>`,
      { requestedUrl: "https://x.test", finalUrl: "https://x.test", renderMode: "static" },
    );
    const all = m.elements.map((e) => e.text).join(" ");
    expect(all).not.toContain("We use cookies");
    expect(all).toContain("Our trusted partners");
  });
});
