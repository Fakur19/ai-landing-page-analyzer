// Secrets (set with `wrangler secret put` / .dev.vars) are not visible to `wrangler types`.
interface Env {
  LLM_BASE_URL?: string;
  LLM_API_KEY?: string;
}
