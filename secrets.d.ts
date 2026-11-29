// Secrets aren't in wrangler.jsonc, so `wrangler types` doesn't generate them.
interface CloudflareEnv {
  RESEND_API_KEY?: string;
  CRON_SECRET?: string;
}
