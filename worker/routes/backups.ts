// Nastavení → Zálohy: operator only (worker/lib/auth.ts guards both the GETs and the POST).
import { Hono } from 'hono';
import { BACKUP_PREFIX, backupStatus, runBackup } from '../lib/backup';
import { fail } from '../lib/http';
import { logDecision } from '../lib/log';
import type { AppEnv } from '../types';

export const backups = new Hono<AppEnv>();

backups.get('/', async (c) => c.json(await backupStatus(c.env)));

backups.post('/', async (c) => {
  try {
    const out = await runBackup(c.env);
    await logDecision(c.env.DB, { kind: 'backup', title: `Záloha databáze: ${out.key.slice(BACKUP_PREFIX.length)} (${Math.round(out.bytes / 1024)} kB)` });
    return c.json(out);
  } catch (e) {
    fail(502, (e as Error).message);
  }
});

/** Download one dump (the browser sends the login cookie with a plain link). */
backups.get('/file', async (c) => {
  const key = c.req.query('key') ?? '';
  if (!key.startsWith(BACKUP_PREFIX) || key.includes('..')) fail(422, 'Neplatný klíč zálohy');
  const obj = await c.env.BACKUPS?.get(key);
  if (!obj) fail(404, 'Záloha nenalezena');
  return new Response(obj.body, {
    headers: {
      'Content-Type': 'application/sql',
      'Content-Disposition': `attachment; filename="${key.slice(BACKUP_PREFIX.length)}"`,
      'Cache-Control': 'no-store',
    },
  });
});
