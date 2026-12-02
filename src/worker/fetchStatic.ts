import { AnalysisError } from "./errors";

export const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

const MAX_BYTES = 3 * 1024 * 1024;

export interface FetchedPage {
  html: string;
  finalUrl: string;
  status: number;
}

/** Plain HTTP fetch of the page's HTML. Used when Browser Rendering is unavailable. */
export async function fetchStatic(url: URL): Promise<FetchedPage> {
  let res: Response;
  try {
    res = await fetch(url.toString(), {
      redirect: "follow",
      signal: AbortSignal.timeout(12_000),
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        "Accept-Language": "en-US,en;q=0.9,id;q=0.8",
      },
    });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new AnalysisError(
      "unreachable",
      timedOut ? "The page took too long to respond." : "We couldn't connect to that page. Check the URL and that the site is online.",
      String(err),
    );
  }

  if (res.status === 401 || res.status === 403 || res.status === 429) {
    throw new AnalysisError(
      "blocked",
      `The site refused our request (HTTP ${res.status}). It may block automated visitors or require a login.`,
    );
  }
  if (!res.ok) {
    throw new AnalysisError("http_error", `The page returned an error (HTTP ${res.status}), so there is nothing to analyze.`);
  }

  const type = res.headers.get("content-type") ?? "";
  if (type && !/html|xml/i.test(type)) {
    throw new AnalysisError("not_html", `That URL is not a web page (content type: ${type.split(";")[0]}).`);
  }

  const html = await readCapped(res, MAX_BYTES);
  return { html, finalUrl: res.url || url.toString(), status: res.status };
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
    if (total >= maxBytes) {
      await reader.cancel();
      break;
    }
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    buf.set(c.subarray(0, Math.min(c.byteLength, total - off)), off);
    off += c.byteLength;
    if (off >= total) break;
  }
  return new TextDecoder("utf-8", { fatal: false, ignoreBOM: false }).decode(buf);
}
