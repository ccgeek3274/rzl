import { describe, expect, it } from 'vitest';
import { backupKey, expiredBackupKeys, missingConfig } from './backup';

const day = 86_400_000;
const now = new Date('2026-12-01T20:00:00Z');
const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * day);

describe('backups', () => {
  it('prunes by age, keeps the newest even when stale, ignores other keys', () => {
    expect(expiredBackupKeys([{ key: 'd1/a', uploaded: at(200) }, { key: 'd1/b', uploaded: at(10) }, { key: 'other/x', uploaded: at(400) }], now)).toEqual(['d1/a']);
    expect(expiredBackupKeys([{ key: 'd1/old', uploaded: at(400) }], now)).toEqual([]);
    expect(expiredBackupKeys([], now)).toEqual([]);
  });

  it('file name without colons; missing configuration listed', () => {
    expect(backupKey(new Date('2026-12-01T20:15:03.123Z'))).toBe('d1/rzl-db-2026-12-01T20-15-03Z.sql');
    expect(missingConfig({ CF_ACCOUNT_ID: 'a', D1_DATABASE_ID: 'b' } as never)).toEqual(['R2 bucket (BACKUPS)', 'secret BACKUP_API_TOKEN']);
  });
});
