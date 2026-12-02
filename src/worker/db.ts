import type { AnalysisFailure, AnalysisResult } from "../shared/schema";

const CACHE_MINUTES = 10;

function isoMinutesAgo(min: number): string {
  return new Date(Date.now() - min * 60_000).toISOString();
}

export async function countRecentByIp(db: D1Database, ip: string): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM analyses WHERE client_ip = ? AND created_at > ?")
    .bind(ip, isoMinutesAgo(60))
    .first<{ n: number }>();
  return row?.n ?? 0;
}

interface AnalysisRow {
  id: string;
  result_json: string | null;
  screenshot: string | null;
}

function hydrate(row: AnalysisRow, cached: boolean): AnalysisResult | null {
  if (!row.result_json) return null;
  const result = JSON.parse(row.result_json) as AnalysisResult;
  result.cached = cached;
  if (result.screenshot) {
    if (row.screenshot) result.screenshot.data_url = `data:image/jpeg;base64,${row.screenshot}`;
    else result.screenshot = null;
  }
  return result;
}

export async function findCached(db: D1Database, url: string): Promise<AnalysisResult | null> {
  const row = await db
    .prepare(
      "SELECT id, result_json, screenshot FROM analyses WHERE url = ? AND status = 'ok' AND created_at > ? ORDER BY created_at DESC LIMIT 1",
    )
    .bind(url, isoMinutesAgo(CACHE_MINUTES))
    .first<AnalysisRow>();
  return row ? hydrate(row, true) : null;
}

export async function getAnalysis(db: D1Database, id: string): Promise<AnalysisResult | null> {
  const row = await db
    .prepare("SELECT id, result_json, screenshot FROM analyses WHERE id = ? AND status = 'ok'")
    .bind(id)
    .first<AnalysisRow>();
  return row ? hydrate(row, false) : null;
}

export async function saveSuccess(
  db: D1Database,
  ip: string,
  result: AnalysisResult,
  screenshotBase64: string | null,
): Promise<void> {
  // D1 rows are limited to ~2 MB; skip an oversized screenshot rather than failing the save.
  const shot = screenshotBase64 && screenshotBase64.length < 1_800_000 ? screenshotBase64 : null;
  const stored = { ...result, screenshot: result.screenshot ? { ...result.screenshot, data_url: "" } : null };
  await db
    .prepare(
      `INSERT INTO analyses (id, url, final_url, client_ip, status, score, render_mode, result_json, screenshot)
       VALUES (?, ?, ?, ?, 'ok', ?, ?, ?, ?)`,
    )
    .bind(result.id, result.url, result.final_url, ip, result.score, result.render_mode, JSON.stringify(stored), shot)
    .run();
}

export async function saveFailure(db: D1Database, id: string, url: string, ip: string, failure: AnalysisFailure): Promise<void> {
  await db
    .prepare("INSERT INTO analyses (id, url, client_ip, status, result_json) VALUES (?, ?, ?, ?, ?)")
    .bind(id, url, ip, failure.code, JSON.stringify(failure))
    .run();
}
