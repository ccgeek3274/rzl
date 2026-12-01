import { describe, expect, it } from 'vitest';
import { eloPostup, eloTermWarning, kpPlaces, type KpRow } from '../postup';
import { DEFAULT_SETTINGS, rankRows, type StandingRow } from '../rzl';

const r = (playerId: number, total: number, extra: Partial<KpRow> = {}): KpRow => ({ playerId, gender: 'M', postup: null, total, placementSum: 100 - total, nTournaments: 5, ...extra });

describe('kpPlaces', () => {
  it('skips direct advancements and girls (as HD14 2025/26: places 2, 4, 5)', () => {
    const rows = [r(1, 60, { postup: '1.10' }), r(2, 55), r(3, 50, { gender: 'F' }), r(4, 45), r(5, 40), r(6, 35)];
    const res = kpPlaces(rows, 3);
    expect([...res.players]).toEqual([2, 4, 5]);
    expect(res.tie).toEqual([]);
  });

  it('a tie on the last place gives the place to everyone tied', () => {
    const rows = [r(1, 60), r(2, 55), r(3, 50), r(4, 50), r(5, 40)];
    const res = kpPlaces(rows, 3);
    expect([...res.players]).toEqual([1, 2, 3, 4]);
    expect(res.tie).toEqual([3, 4]);
  });

  it('no places, fewer players than places, players without games', () => {
    expect(kpPlaces([r(1, 60)], 0).players.size).toBe(0);
    expect([...kpPlaces([r(1, 60), r(2, 0, { nTournaments: 0 })], 3).players]).toEqual([1]);
  });
});

describe('direct advancement by Elo', () => {
  const s = { ...DEFAULT_SETTINGS, ppElo: { '14': 1400, '12': 1300 } };
  it('limit of the category, boys only', () => {
    expect(eloPostup({ lokId: 1, birthYear: 2013, gender: 'M', elo: 1450 }, s, 2025)).toEqual({ category: '14', limit: 1400 });
    expect(eloPostup({ lokId: 1, birthYear: 2013, gender: 'M', elo: 1399 }, s, 2025)).toBeNull();
    expect(eloPostup({ lokId: 1, birthYear: 2013, gender: 'F', elo: 1800 }, s, 2025)).toBeNull();
    expect(eloPostup({ lokId: 1, birthYear: 2010, gender: 'M', elo: 1800 }, s, 2025)).toBeNull(); // HD16: no limit set
    expect(eloPostup({ lokId: 1, birthYear: null, gender: 'M', elo: 1800 }, s, 2025)).toBeNull();
    // Junioři advance nowhere – neither juniors nor adult club members (also "J"), even with a limit stored.
    const j = { ...s, ppElo: { J: 1700 } };
    expect(eloPostup({ lokId: 1, birthYear: 2010, gender: 'M', elo: 1800 }, j, 2025)).toBeNull();
    expect(eloPostup({ lokId: 1, birthYear: 1985, gender: 'M', elo: 2300 }, j, 2025)).toBeNull();
  });

  it('warns before the list is out and when a newer one is current', () => {
    expect(eloTermWarning('1.10', 2026, '2026-09-20')).toMatch(/nevyšla/);
    expect(eloTermWarning('1.10', 2026, '2026-10-05')).toBeNull();
    expect(eloTermWarning('1.10', 2026, '2027-02-03')).toMatch(/1\.2\./);
    expect(eloTermWarning('1.2', 2026, '2027-01-15')).toMatch(/nevyšla/);
    expect(eloTermWarning('1.2', 2026, '2027-02-03')).toBeNull();
  });
});

describe('rankRows', () => {
  it('players without a result stay unranked at the end', () => {
    const row = (playerId: number, total: number, n: number): StandingRow => ({ playerId, rank: 0, tied: false, total, placementSum: 10, nTournaments: n, results: {} });
    const rows = [row(1, 20, 3), row(2, 10, 2), row(3, 0, 0)];
    rankRows(rows);
    expect(rows.map((x) => x.rank)).toEqual([1, 2, 0]);
  });
});
