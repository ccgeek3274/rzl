import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { kpPlaces } from '../../../shared/postup';
import { categoryOf, computeStandings, DEFAULT_SETTINGS, rankRows, roundPlacements, seasonCategories, type StPlayer } from '../../../shared/rzl';
import type { CalcDataDto } from '../../../shared/types';
import { calcWorkbook } from './calcWorkbook';

// Synthetic season (no real names): 3 rounds × A/B/C, best 2 results, every special case the formulas must handle.
const Y = 2030;
type P = CalcDataDto['players'][number];
const player = (id: number, birthYear: number | null, extra: Partial<P> = {}): P => ({
  id,
  name: `Hráč ${id}`,
  gender: 'M',
  birthYear,
  lokId: null,
  club: 'Oddíl',
  region: 'in',
  regionBy: 'club',
  postup: null,
  postupElo: null,
  ...extra,
});

function season(): CalcDataDto {
  const players: P[] = [
    player(1, 2022),
    player(2, 2022),
    player(3, 2022, { gender: 'F' }), // girl: no advancement place
    player(4, 2022, { postup: 'mcr' }), // direct advancement: skipped for places
    player(5, 2022),
    player(6, 2020),
    player(7, 2020),
    player(8, 2020, { region: 'out' }), // outside the region: not counted, not placed
    player(9, 2025), // HD8
    player(10, 2016), // HD16 (also tied with 11)
    player(11, 2016),
    player(12, 2018, { postup: '1.10', postupElo: 1500 }), // direct advancement, never played
    player(13, 2000), // Junioři
    player(14, 2020, { region: null, regionBy: null }), // undecided region
  ];
  const settings = { bestN: 2, scoring: DEFAULT_SETTINGS.scoring, hd8: true, kp: { '10': 2, '12': 1, '16': 1, '14': 1 } };
  const rounds = [1, 2, 3].map((o) => ({ id: 10 + o, ordinal: o, place: `Místo ${o}`, date: `${Y}-1${o - 1}-01` }));
  const tournaments = rounds.flatMap((r) => (['A', 'B', 'C'] as const).map((g, i) => ({ id: r.id * 10 + i, roundId: r.id, grp: g, tnr: 900000 + r.id * 10 + i })));
  // [round ordinal, group, player id or null, rank, points]
  const raw: [number, 'A' | 'B' | 'C', number | null, number, number][] = [
    [1, 'A', 10, 1, 3],
    [1, 'A', 11, 2, 3],
    [1, 'A', 8, 3, 2],
    [1, 'B', 6, 1, 5.5],
    [1, 'B', 7, 2, 4],
    [1, 'B', 1, 3, 4],
    [1, 'C', 2, 1, 6],
    [1, 'C', 3, 2, 5],
    [1, 'C', null, 3, 4.5], // unassigned row
    [1, 'C', 4, 4, 4],
    [1, 'C', 9, 5, 2],
    [2, 'A', 11, 1, 3],
    [2, 'A', 10, 2, 3],
    [2, 'B', 1, 1, 6],
    [2, 'B', 14, 2, 5],
    [2, 'B', 7, 3, 3.5],
    [2, 'C', 5, 1, 7],
    [2, 'C', 2, 2, 5],
    [2, 'C', 3, 3, 4],
    [2, 'C', 13, 4, 1],
    [3, 'A', 6, 1, 3.5],
    [3, 'B', 2, 1, 5],
    [3, 'B', 1, 2, 4.5],
    [3, 'C', 5, 1, 6], // excluded below
    [3, 'C', 4, 2, 6],
    [3, 'C', 9, 3, 6], // rank corrected by hand below
    [3, 'C', 3, 4, 2],
  ];
  const tOf = (o: number, g: string) => tournaments.find((t) => t.grp === g && rounds.find((r) => r.id === t.roundId)!.ordinal === o)!;
  const entries = raw.map(([o, g, pid, rank, points], i) => ({
    id: i + 1,
    tournamentId: tOf(o, g).id,
    snr: i + 1,
    crName: pid ? `Hráč ${pid}` : 'Neznámý',
    crLokId: null,
    crClub: 'Oddíl',
    rank,
    points,
    crRank: null as number | null,
    crPoints: null as number | null,
    playerId: pid,
    excluded: o === 3 && pid === 5,
  }));
  const corrected = entries.find((e) => e.playerId === 9 && e.rank === 3)!;
  corrected.crPoints = 5; // chess-results said 5, the operator corrected it to 6

  // The application's results (shared rules engine), as worker/lib/season.ts calcData builds them.
  const st = new Map<number, StPlayer>(players.map((p) => [p.id, { id: p.id, eligible: p.region === 'in', birthYear: p.birthYear }]));
  const stEntries = entries.map((e) => ({ id: e.id, tournamentId: e.tournamentId, playerId: e.playerId, rank: e.rank, points: e.points, excluded: e.excluded }));
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const stRounds = rounds.map((r) => ({ ...r }));
  const stTournaments = tournaments.map((t) => ({ id: t.id, roundId: t.roundId, group: t.grp }));
  const standings = computeStandings(stRounds, stTournaments, stEntries, st, s);
  const placements = roundPlacements(stRounds, stTournaments, stEntries, st);
  const counted = new Set(standings.flatMap((r) => Object.values(r.results).filter((x) => x.counted).map((x) => x.entryId)));
  const rows = [...standings, { playerId: 12, rank: 0, tied: false, total: 0, placementSum: 0, nTournaments: 0, results: {} }];
  rankRows(rows);
  const pById = new Map(players.map((p) => [p.id, p]));
  const cat = (id: number) => categoryOf(pById.get(id)!.birthYear, Y, true);
  const catRank = new Map<number, number>();
  const kp = new Set<number>();
  for (const c of seasonCategories(true)) {
    const inCat = rows.filter((r) => cat(r.playerId) === c.id).map((r) => ({ ...r }));
    rankRows(inCat);
    for (const r of inCat) catRank.set(r.playerId, r.rank);
    const n = settings.kp[c.id as keyof typeof settings.kp] ?? 0;
    for (const id of kpPlaces(inCat.map((r) => ({ ...r, gender: pById.get(r.playerId)!.gender, postup: pById.get(r.playerId)!.postup })), n).players) kp.add(id);
  }
  return {
    season: { id: 1, name: `${Y}/${(Y + 1) % 100}`, startYear: Y },
    settings,
    rounds,
    tournaments,
    entries: entries.map(({ id, ...e }) => ({ ...e, appPlacement: placements.get(id) ?? null, appCounted: counted.has(id) })),
    players,
    app: rows.map((r) => ({
      playerId: r.playerId,
      rank: r.rank,
      total: r.total,
      placementSum: r.placementSum,
      nTournaments: r.nTournaments,
      category: cat(r.playerId),
      catRank: catRank.get(r.playerId) ?? 0,
      kp: kp.has(r.playerId),
    })),
  };
}

describe('calcWorkbook', () => {
  it('has the guide, standings per category and the data sheets; formulas carry no precomputed results', () => {
    const wb = calcWorkbook(ExcelJS, season());
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Návod', 'Celkem', 'Junioři', 'HD 16', 'HD 14', 'HD 12', 'HD 10', 'HD 8', 'Hráči', 'Výsledky', 'Nastavení']);
    expect(wb.calcProperties.fullCalcOnLoad).toBe(true);
    const v = wb.getWorksheet('Výsledky')!;
    const formula = v.getCell('R2').value as { formula: string; result?: unknown };
    expect(formula.formula).toContain('COUNTIFS(V_Kolo');
    expect(formula.result).toBeUndefined();
    expect(v.rowCount).toBe(28);
  });
});

// The real check: LibreOffice recalculates the workbook and every result must match the application's.
const soffice = (() => {
  try {
    execFileSync('soffice', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

async function recalc(d: CalcDataDto): Promise<Record<string, string[][]>> {
  const dir = mkdtempSync(join(tmpdir(), 'rzl-calc-'));
  try {
    await calcWorkbook(ExcelJS, d).xlsx.writeFile(join(dir, 'w.xlsx'));
    execFileSync(
      'soffice',
      [`-env:UserInstallation=file://${dir}/profile`, '--headless', '--convert-to', 'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,-1', '--outdir', join(dir, 'out'), join(dir, 'w.xlsx')],
      { stdio: 'ignore', timeout: 120_000 }
    );
    const out: Record<string, string[][]> = {};
    for (const f of readdirSync(join(dir, 'out'))) {
      out[f.replace(/^w-|\.csv$/g, '')] = readFileSync(join(dir, 'out', f), 'utf8')
        .split('\n')
        .map((l) => l.split(','));
    }
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe.skipIf(!soffice)('calcWorkbook in LibreOffice', () => {
  it('reproduces the application exactly', async () => {
    const out = await recalc(season());
    const differences = out['Návod'].find((r) => r[0] === 'Rozdílů oproti aplikaci')![1];
    expect(differences).toBe('0');
    const all = Object.values(out).flat().flat().join(' ');
    expect(all).not.toMatch(/Err:|#N\/A|#VALUE|#NAME|#REF/);
    // Advancement places: HD10 = two boys without a direct advancement, HD16 = a tie on the only place.
    const kpOf = (sheet: string) => out[sheet].filter((r) => r.includes('KP') && r[0] !== '').map((r) => r[1]);
    expect(kpOf('HD 10')).toEqual(['R0001', 'R0002']);
    expect(kpOf('HD 16').sort()).toEqual(['R0010', 'R0011']);
    // The unplayed direct advancement is listed without a rank.
    const pp = out['HD 14'].find((r) => r[1] === 'R0012')!;
    expect(pp[0]).toBe('');
  }, 180_000);

  it('flags a difference', async () => {
    const d = season();
    d.app[0].total += 1;
    d.entries[0].appCounted = !d.entries[0].appCounted;
    const out = await recalc(d);
    expect(Number(out['Návod'].find((r) => r[0] === 'Rozdílů oproti aplikaci')![1])).toBeGreaterThanOrEqual(2);
  }, 180_000);
});
