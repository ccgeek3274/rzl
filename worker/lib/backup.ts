/**
 * Backup of the production D1 to R2 on demand (Nastavení → Zálohy), same approach as pgn-base.
 *
 * D1 Time Travel restores the whole database up to 30 days back, but lives inside the database. This keeps plain SQL dumps
 * in R2 (bucket rzl-backups) — readable by sqlite3, restorable into a fresh D1 with `wrangler d1 execute --file`.
 * A Worker has no binding to dump D1, so it calls the REST export API (what `wrangler d1 export` uses; secret
 * BACKUP_API_TOKEN with Account → D1 → Edit). The API is asynchronous: POST starts the export, re-POSTing with
 * `current_bookmark` polls it, the result is a one-hour signed URL to the .sql file.
 */
import type { Bindings } from '../types';

export const BACKUP_PREFIX = 'd1/';
/** Dumps older than this are pruned (the newest one always survives). */
export const BACKUP_MAX_AGE_DAYS = 180;
const POLL_INTERVAL_MS = 3000;
const POLL_TIMEOUT_MS = 5 * 60 * 1000;

type ExportResult = { at_bookmark?: string; status?: 'active' | 'complete' | 'error'; error?: string; result?: { signed_url?: string } };

export type BackupInfo = { key: string; bytes: number; uploaded: string };
export type BackupStatus = { configured: boolean; missing: string[]; backups: BackupInfo[]; maxAgeDays: number };

/** Keys older than `maxAgeDays` — except the newest backup, kept even when stale. */
export function expiredBackupKeys(objects: { key: string; uploaded: Date }[], now: Date, maxAgeDays = BACKUP_MAX_AGE_DAYS): string[] {
  const ours = objects.filter((o) => o.key.startsWith(BACKUP_PREFIX));
  if (!ours.length) return [];
  const newest = ours.reduce((a, b) => (b.uploaded > a.uploaded ? b : a));
  const cutoff = now.getTime() - maxAgeDays * 86_400_000;
  return ours.filter((o) => o !== newest && o.uploaded.getTime() < cutoff).map((o) => o.key);
}

export function backupKey(now: Date): string {
  // 2026-12-01T20-15-03Z — colons are legal in R2 keys but awkward in file names.
  return `${BACKUP_PREFIX}rzl-db-${now.toISOString().replace(/\.\d+Z$/, 'Z').replace(/:/g, '-')}.sql`;
}

export function missingConfig(env: Bindings): string[] {
  return [
    !env.BACKUPS && 'R2 bucket (BACKUPS)',
    !env.BACKUP_API_TOKEN && 'secret BACKUP_API_TOKEN',
    !env.CF_ACCOUNT_ID && 'CF_ACCOUNT_ID',
    !env.D1_DATABASE_ID && 'D1_DATABASE_ID',
  ].filter((x): x is string => !!x);
}

async function startOrPollExport(env: Bindings, bookmark?: string): Promise<ExportResult> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/d1/database/${env.D1_DATABASE_ID}/export`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.BACKUP_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(bookmark ? { output_format: 'polling', current_bookmark: bookmark } : { output_format: 'polling' }),
  });
  const body = (await res.json().catch(() => null)) as { success?: boolean; errors?: { message?: string }[]; result?: ExportResult } | null;
  if (!res.ok || !body?.success || !body.result) throw new Error(`D1 export API: ${body?.errors?.map((e) => e.message).join('; ') || `HTTP ${res.status}`}`);
  return body.result;
}

/** Dump the database into R2 and prune old dumps. */
export async function runBackup(env: Bindings, now = new Date()): Promise<BackupInfo & { deleted: string[] }> {
  const missing = missingConfig(env);
  if (missing.length) throw new Error(`Záloha není nastavená: chybí ${missing.join(', ')}`);
  let r = await startOrPollExport(env);
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (r.status !== 'complete') {
    if (r.status === 'error') throw new Error(`D1 export selhal: ${r.error ?? 'neznámá chyba'}`);
    if (Date.now() > deadline) throw new Error('D1 export nedoběhl do 5 minut');
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    r = await startOrPollExport(env, r.at_bookmark);
  }
  if (!r.result?.signed_url) throw new Error('D1 export nevrátil odkaz na soubor');
  const dump = await fetch(r.result.signed_url);
  if (!dump.ok) throw new Error(`Stažení dumpu: HTTP ${dump.status}`);
  // Buffered: R2 put needs a known length; the dump has a few MB.
  const sql = await dump.arrayBuffer();
  if (!sql.byteLength) throw new Error('D1 export vrátil prázdný soubor');
  const key = backupKey(now);
  await env.BACKUPS!.put(key, sql, { httpMetadata: { contentType: 'application/sql' }, customMetadata: { bookmark: r.at_bookmark ?? '' } });
  const listed = await env.BACKUPS!.list({ prefix: BACKUP_PREFIX, limit: 1000 });
  const deleted = expiredBackupKeys(listed.objects, now);
  if (deleted.length) await env.BACKUPS!.delete(deleted);
  return { key, bytes: sql.byteLength, uploaded: now.toISOString(), deleted };
}

export async function backupStatus(env: Bindings): Promise<BackupStatus> {
  const missing = missingConfig(env);
  const listed = env.BACKUPS ? await env.BACKUPS.list({ prefix: BACKUP_PREFIX, limit: 1000 }) : { objects: [] as R2Object[] };
  const backups = listed.objects
    .map((o) => ({ key: o.key, bytes: o.size, uploaded: o.uploaded.toISOString() }))
    .sort((a, b) => b.uploaded.localeCompare(a.uploaded));
  return { configured: !missing.length, missing, backups, maxAgeDays: BACKUP_MAX_AGE_DAYS };
}
