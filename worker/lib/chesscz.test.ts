import { afterEach, describe, expect, it, vi } from 'vitest';
import { getClubMembers } from './chesscz';

/** Minimal D1 stub: the rate gate always has a free slot; records whether chess.cz got blocked. */
function stubDb() {
  const calls: string[] = [];
  const db = {
    prepare: (sql: string) => ({
      bind: () => ({
        first: async () => null,
        run: async () => {
          calls.push(sql);
          return { meta: { changes: 1 } };
        },
      }),
    }),
  } as unknown as D1Database;
  return { db, blocked: () => calls.some((s) => s.includes('blocked_until')) };
}
const ok = () => new Response(JSON.stringify([{ czeId: 1, fullName: ' Hráč Prvý ', birthYear: 2014, czeStdElo: 1500 }]), { status: 200 });

afterEach(() => vi.unstubAllGlobals());

describe('chess.cz requests', () => {
  it('a timeout is retried once and does not block', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError')).mockResolvedValueOnce(ok());
    vi.stubGlobal('fetch', fetch);
    const { db, blocked } = stubDb();
    const list = await getClubMembers(db, '12403');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(list?.[0]).toMatchObject({ czeId: 1, fullName: 'Hráč Prvý' });
    expect(blocked()).toBe(false);
  });

  it('two failures in a row: chess.cz is left alone for a while', async () => {
    const fetch = vi.fn().mockRejectedValue(new DOMException('timeout', 'TimeoutError'));
    vi.stubGlobal('fetch', fetch);
    const { db, blocked } = stubDb();
    expect(await getClubMembers(db, '12403')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(blocked()).toBe(true);
  });
});
