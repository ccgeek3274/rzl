export type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  /** 'development' enables dev-only features; anything else (or missing) = production. */
  ENVIRONMENT?: string;
  /** The operator password (secret: `wrangler secret put ADMIN_PASSWORD`, locally `.dev.vars`). Missing = nobody can log in. */
  ADMIN_PASSWORD?: string;
  /** Local dev only (`.dev.vars`): "1" = login cookie without Secure, so a phone / another PC on the LAN can log in over http. */
  DEV_INSECURE_COOKIE?: string;
  /** Cloudflare rate limiting of login attempts (wrangler.jsonc `ratelimits`). */
  LOGIN_LIMIT?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  /** Backups (worker/lib/backup.ts): R2 bucket rzl-backups, the D1 export API token (secret) and ids for the API call. */
  BACKUPS?: R2Bucket;
  BACKUP_API_TOKEN?: string;
  CF_ACCOUNT_ID?: string;
  D1_DATABASE_ID?: string;
};

export type AppEnv = { Bindings: Bindings; Variables: { admin: boolean } };
