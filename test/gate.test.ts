import { describe, expect, it } from "vitest";
import { extractPage } from "../src/worker/extract";
import { assertAnalyzable } from "../src/worker/gate";

const make = (body: string, title = "Page", renderMode: "browser" | "static" = "static") =>
  extractPage(`<html><head><title>${title}</title></head><body>${body}</body></html>`, {
    requestedUrl: "https://x.test/",
    finalUrl: "https://x.test/",
    renderMode,
  });

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

describe("assertAnalyzable", () => {
  it("rejects pages with too little text", () => {
    expect(() => assertAnalyzable(make(`<h1>Hello</h1><p>${words(20)}</p>`))).toThrowError(/Only \d+ words/);
  });

  it("rejects bot-challenge pages", () => {
    try {
      assertAnalyzable(make(`<p>Checking your browser before accessing. ${words(100)}</p>`, "Just a moment..."));
      throw new Error("should have thrown");
    } catch (e) {
      expect((e as { code: string }).code).toBe("blocked");
    }
  });

  it("rejects parked domains", () => {
    expect(() => assertAnalyzable(make(`<h1>This domain is for sale</h1><p>${words(100)}</p>`))).toThrowError(/parked/);
  });

  it("accepts a normal page", () => {
    expect(() => assertAnalyzable(make(`<h1>Great offer</h1><p>${words(150)}</p><a class="btn" href="/buy">Buy now</a>`))).not.toThrow();
  });
});
