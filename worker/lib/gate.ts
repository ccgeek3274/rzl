// Global outbound rate gate kept in D1 (one row per upstream). Both chess.cz and chess-results
// punish bursts, so every upstream request must pass through here.

export type GateId = 'chesscz' | 'chessresults';

const MIN_GAP_MS: Record<GateId, number> = { chesscz: 350, chessresults: 1000 };
const MAX_WAIT_MS = 15_000;

/** Wait for a free slot; returns false when blocked or the wait would be too long. */
export async function acquire(db: D1Database, id: GateId): Promise<boolean> {
  const started = Date.now();
  while (true) {
    const now = Date.now();
    const row = await db.prepare('SELECT last_fetch_at, blocked_until FROM rate_gate WHERE id = ?').bind(id).first<{ last_fetch_at: number; blocked_until: number }>();
    if (!row) return true;
    if (row.blocked_until > now) return false;
    const res = await db
      .prepare('UPDATE rate_gate SET last_fetch_at = ? WHERE id = ? AND last_fetch_at <= ?')
      .bind(now, id, now - MIN_GAP_MS[id])
      .run();
    if ((res.meta?.changes ?? 0) > 0) return true;
    const wait = row.last_fetch_at + MIN_GAP_MS[id] - Date.now() + 20;
    if (Date.now() - started + wait > MAX_WAIT_MS) return false;
    await new Promise((r) => setTimeout(r, Math.max(wait, 20)));
  }
}

export async function block(db: D1Database, id: GateId, ms: number): Promise<void> {
  await db.prepare('UPDATE rate_gate SET blocked_until = ? WHERE id = ?').bind(Date.now() + ms, id).run();
}

/** "chess.cz neodpovídá – další pokus v 20:15" (Prague time) while blocked, else a generic retry message. */
export async function unavailableMessage(db: D1Database, id: GateId, name: string): Promise<string> {
  const row = await db.prepare('SELECT blocked_until FROM rate_gate WHERE id = ?').bind(id).first<{ blocked_until: number }>();
  if (row && row.blocked_until > Date.now()) {
    const at = new Date(row.blocked_until).toLocaleTimeString('cs-CZ', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit' });
    return `${name} neodpovídá – aplikace ho chvíli nechává odpočinout (ochrana proti zablokování), další pokus v ${at}`;
  }
  return `${name} není dostupné, zkuste to za chvíli`;
}
