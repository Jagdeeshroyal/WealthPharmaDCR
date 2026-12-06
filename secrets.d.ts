// Secrets aren't in wrangler.jsonc, so `wrangler types` doesn't generate them.
interface CloudflareEnv {
  GMAIL_USER?: string;
  GMAIL_APP_PASSWORD?: string;
  CRON_SECRET?: string;
}
