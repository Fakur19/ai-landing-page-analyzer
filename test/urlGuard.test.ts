import { describe, expect, it } from "vitest";
import { normalizeAndValidateUrl } from "../src/worker/urlGuard";

describe("normalizeAndValidateUrl", () => {
  it("adds https and strips the fragment", () => {
    expect(normalizeAndValidateUrl("example.com/page#top").toString()).toBe("https://example.com/page");
  });

  it.each([
    "ftp://example.com",
    "http://localhost:3000",
    "http://127.0.0.1",
    "http://10.0.0.5/admin",
    "http://169.254.169.254/latest/meta-data",
    "http://192.168.1.1",
    "http://[::1]/",
    "http://user:pass@example.com",
    "http://intranet",
    "http://printer.local",
    "https://example.com:8443",
    "",
  ])("rejects %s", (u) => {
    expect(() => normalizeAndValidateUrl(u)).toThrow();
  });
});
