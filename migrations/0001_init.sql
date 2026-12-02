-- Every LLM call (vision + analysis + retries, successful or failed) lands in this single table.
CREATE TABLE llm_calls (
  id             TEXT PRIMARY KEY,
  analysis_id    TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  provider       TEXT NOT NULL,           -- e.g. deepseek, workers-ai
  model          TEXT NOT NULL,
  purpose        TEXT NOT NULL,           -- visual | analysis | analysis_retry
  prompt_version TEXT NOT NULL,
  input          TEXT NOT NULL,           -- full request messages (JSON); images replaced by a placeholder + hash
  output         TEXT,                    -- raw model output
  input_tokens   INTEGER,
  output_tokens  INTEGER,
  total_tokens   INTEGER,
  latency_ms     INTEGER NOT NULL,
  status         TEXT NOT NULL,           -- ok | error
  error          TEXT
);
CREATE INDEX idx_llm_calls_analysis ON llm_calls (analysis_id);
CREATE INDEX idx_llm_calls_created ON llm_calls (created_at);

CREATE TABLE analyses (
  id           TEXT PRIMARY KEY,
  url          TEXT NOT NULL,
  final_url    TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  client_ip    TEXT,
  status       TEXT NOT NULL,             -- ok | unreadable | insufficient_content | error
  score        INTEGER,
  render_mode  TEXT,                      -- browser | static
  result_json  TEXT,
  screenshot   TEXT                       -- base64 JPEG (above the fold), may be NULL
);
CREATE INDEX idx_analyses_url ON analyses (url, created_at);
CREATE INDEX idx_analyses_ip ON analyses (client_ip, created_at);
