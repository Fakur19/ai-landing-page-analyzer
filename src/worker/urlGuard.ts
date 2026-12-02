import { AnalysisError } from "./errors";

const BLOCKED_HOST_SUFFIXES = [".local", ".internal", ".localhost", ".lan", ".home", ".corp"];

function isPrivateIPv4(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) || // link-local / cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224 // multicast / reserved
  );
}

function isPrivateIPv6(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!h.includes(":")) return false;
  return h === "::" || h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80") || h.startsWith("::ffff:");
}

/**
 * Normalises user input into an absolute http(s) URL and rejects targets we must never fetch
 * (local/private hosts, credentials in the URL, non-web schemes).
 */
export function normalizeAndValidateUrl(input: string): URL {
  const raw = (input ?? "").trim();
  if (!raw) throw new AnalysisError("invalid_url", "Please enter a URL.");
  if (raw.length > 2048) throw new AnalysisError("invalid_url", "That URL is too long.");

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new AnalysisError("invalid_url", "That doesn't look like a valid URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AnalysisError("invalid_url", "Only http:// and https:// pages can be analyzed.");
  }
  if (url.username || url.password) {
    throw new AnalysisError("invalid_url", "URLs with embedded credentials are not allowed.");
  }
  if (url.port && url.port !== "80" && url.port !== "443") {
    throw new AnalysisError("invalid_url", "Only standard web ports (80/443) are supported.");
  }

  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s)) ||
    isPrivateIPv4(host) ||
    isPrivateIPv6(host) ||
    (!host.includes(".") && !host.includes(":"))
  ) {
    throw new AnalysisError("invalid_url", "That address points to a private or local network and can't be analyzed.");
  }

  url.hash = "";
  return url;
}
