import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import type { RoundResult } from '../../../shared/rzl';
import type { RoundDto, SeasonPlayerDto, StandingDto } from '../../../shared/types';
import { cell, headerGrid, pdfSection, sheetName } from './model';
import { countedText, FILL, officialReport, playersExport, standingsExport } from './reports';
import { csvText, pdfDefinition, xlsxWorkbook } from './render';
import { emptyTableState, tableView } from '../lib/tableView';

const season = { name: '2030/31', startYear: 2030, settings: { hd8: true } as never };
const rounds: RoundDto[] = [
  { id: 1, ordinal: 1, place: 'Alfa', date: '2030-09-20' },
  { id: 2, ordinal: 2, place: 'Beta nad Gamou', date: '2030-10-18' },
];
const res = (roundId: number, points: number, placement: number, counted: boolean): RoundResult => ({
  roundId,
  entryId: roundId * 100 + placement,
  group: 'B',
  tourPoints: 3,
  rank: placement,
  points,
  placement,
  counted,
});
const row = (playerId: number, name: string, gender: 'M' | 'F', birthYear: number, category: StandingDto['category'], rank: number, results: RoundResult[]): StandingDto => ({
  playerId,
  otherNames: [],
  rank,
  tied: false,
  total: results.filter((r) => r.counted).reduce((a, r) => a + r.points, 0),
  placementSum: results.filter((r) => r.counted).reduce((a, r) => a + r.placement, 0),
  nTournaments: results.length,
  results: Object.fromEntries(results.map((r) => [r.roundId, r])),
  name,
  lokId: playerId > 2 ? null : 10000 + playerId,
  gender,
  genderSource: 'chesscz',
  birthYear,
  category,
  marker: '',
  club: 'Klub',
  rzlElo: 1000,
  lokElo: null,
  lokRapidElo: null,
  postup: null,
  postupElo: null,
  kp: false,
});
const data = {
  rounds,
  bestN: 1,
  rows: [
    row(1, 'Hráč Prvý', 'M', 2018, '12', 1, [res(1, 12, 1, true), res(2, 4.5, 9, false)]),
    row(2, 'Hráčka Druhá', 'F', 2019, '12', 2, [res(2, 11, 2, true)]),
    row(3, 'Hráčka Malá', 'F', 2025, '8', 3, [res(1, 5, 20, true)]),
  ],
};

describe('countedText', () => {
  it('Czech numerals', () => {
    expect(countedText(5, 9)).toBe('započítáno pět nejlepších výsledků z devíti turnajů');
    expect(countedText(3, 4)).toBe('započítány tři nejlepší výsledky z čtyř turnajů');
    expect(countedText(1, 1)).toBe('započítán jeden nejlepší výsledek z jednoho turnaje');
  });
});

describe('official sheet', () => {
  it('overall: all rounds, counted results large, names filled, H8/D8', () => {
    const r = officialReport(season, data, false);
    expect(r.file).toBe('RZL_2030');
    expect(r.head[1][0].text).toBe('Konečné pořadí');
    const partial = officialReport(season, { ...data, rounds: [...rounds, { id: 3, ordinal: 3, place: 'Delta', date: null }] }, false);
    expect(partial.head[1][0].text).toBe('Průběžné pořadí po 2. kole');
    const s = r.sections[0];
    expect(s.columns).toHaveLength(12 + 2 * rounds.length);
    expect(s.groups?.map((g) => g.lines)).toEqual([['Celkem'], ['Alfa', '20.09.2030'], ['Beta nad Gamou', '18.10.2030']]);
    const [first, , small] = s.rows;
    expect(cell(first[1])).toMatchObject({ v: 'Hráč Prvý', fill: FILL.M });
    expect(cell(first[12])).toMatchObject({ v: 12, size: 8, bold: true });
    expect(cell(first[14])).toMatchObject({ v: 4.5, size: 5.5 });
    expect(cell(small[6])).toMatchObject({ v: 'D8', fill: FILL.D8 });
    expect(cell(small[7]).v).toBe('25');
    expect(s.columns.map((c) => c.head[0])).not.toContain('VT');
    expect(s.columns[6].head).toEqual(['D']);
  });

  it('advancement: direct red with its Elo, places green in the category sheet only, unranked without a number', () => {
    const rows = [
      { ...data.rows[0], postup: '1.2', postupElo: 1450 },
      { ...data.rows[1], kp: true },
      { ...data.rows[2], postup: 'mcr', rank: 0, nTournaments: 0, results: {}, total: 0 },
    ];
    const all = officialReport(season, { ...data, rows }, false).sections[0].rows;
    expect(cell(all[0][1]).fill).toBe(FILL.PP);
    expect(cell(all[0][3])).toMatchObject({ v: 1450, color: '00A651' });
    expect(cell(all[1][1]).fill).toBe(FILL.F); // no green in the overall sheet
    expect(cell(all[1][3]).v).toBeNull(); // ELO only for direct advancement
    expect(cell(all[2][3]).v).toBe('MČR');
    expect(cell(all[2][0]).v).toBeNull();
    const cat = officialReport(season, { ...data, rows }, true).sections[0].rows;
    expect(cell(cat[1][1]).fill).toBe(FILL.KP);
    const tab = standingsExport(season, { ...data, rows }).build(['all'], { fill: false }).sections[0].rows;
    expect(tab.map((r) => cell(r[r.length - 1]).v)).toEqual(['PP ELO 1.2.', 'KP', 'PP MČR']);
  });

  it('by category: re-ranked sections', () => {
    const r = officialReport(season, data, true);
    expect(r.file).toBe('RZL_2030_kategorie');
    expect(r.sections.map((s) => s.name)).toEqual(['HD12', 'HD8']);
    expect(r.sections[1].rows[0][0]).toBe(1);
    expect(r.sections[1].title?.[0].text).toBe('Kategorie HD8');
  });

  it('header grid: group lines above the bottom line, merged', () => {
    const g = headerGrid(officialReport(season, data, false).sections[0]);
    expect(g).toHaveLength(3);
    expect(g[0][12]).toEqual({ text: 'Alfa', span: 2, group: true });
    expect(g[0][13]).toBeNull();
    expect(g[1][2]?.text).toBe('Rapid');
    expect(g[2][12]?.text).toBe('body');
  });
});

describe('tab exports', () => {
  it('standings: chosen sets, girls re-ranked, data-only columns left out of PDF', () => {
    const e = standingsExport(season, data);
    expect(e.sets.map((s) => s.key)).toEqual(['all', 'J', '16', '14', '12', '10', '8', 'girls']);
    const one = e.build(['girls'], { fill: false });
    expect(one.file).toBe('RZL_2030-31_poradi_divky');
    expect(one.sections).toHaveLength(1);
    expect(one.sections[0].title).toBeUndefined();
    expect(one.sections[0].rows.map((r) => [r[0], cell(r[1]).v])).toEqual([
      [1, 'Hráčka Druhá'],
      [2, 'Hráčka Malá'],
    ]);
    const s = one.sections[0];
    const heads = s.columns.map((c) => c.head[0]);
    expect(heads.indexOf('D')).toBe(heads.indexOf('Nar.') - 1);
    expect(one.sections[0].rows.map((r) => cell(r[heads.indexOf('D')]).v)).toEqual(['D', 'D8']);
    expect(s.columns.some((c) => c.head[0] === 'RŽL ID')).toBe(true);
    expect(pdfSection(s).columns.some((c) => c.head[0] === 'RŽL ID')).toBe(false);
    const many = e.build(['all', '12'], { fill: true });
    expect(many.file).toBe('RZL_2030-31_poradi');
    expect(many.sections.map((x) => x.title?.[0].text)).toEqual(['Celkové pořadí', 'HD 12']);
    expect(cell(many.sections[0].rows[1][1]).fill).toBe(FILL.F);
  });

  it('current view: rows as shown, one section, filter in the subtitle', () => {
    expect(standingsExport(season, data).current).toBeUndefined();
    const shown = [data.rows[2], data.rows[0]];
    const r = standingsExport(season, data, { rows: shown, label: 'Celkové pořadí', filter: 'filtr: oddíl: Klub' }).current!({ fill: false });
    expect(r.file).toBe('RZL_2030-31_poradi_vyber');
    expect(r.sections).toHaveLength(1);
    expect(r.sections[0].rows.map((x) => x[0])).toEqual([3, 1]);
    expect(r.head[1][0].text).toContain('filtr: oddíl: Klub');
  });

  it('players: note only for the operator', () => {
    const p = { id: 7, name: 'Hráč Prvý', gender: 'M', birthYear: 2018, category: '12', club: 'Klub', eligibility: 'in', tournaments: 2, rzlElo: 1000, chesscz: null, note: 'interní', lokId: null } as unknown as SeasonPlayerDto;
    const q = { ...p, id: 8, name: 'Hráč Cizí', eligibility: 'out', note: null } as SeasonPlayerDto;
    const e = playersExport(season, [p, q], false);
    expect(e.option?.default).toBe(true);
    const region = e.build(['all'], { fill: false, option: true }).sections[0];
    expect(region.rows).toHaveLength(1);
    expect(region.columns.map((c) => c.head[0])).not.toContain('Region');
    const everyone = e.build(['all'], { fill: false, option: false }).sections[0];
    expect(everyone.rows).toHaveLength(2);
    const heads = everyone.columns.map((c) => c.head[0]);
    expect(heads.indexOf('D')).toBe(heads.indexOf('Nar.') - 1);
    const pub = playersExport(season, [p], false).build(['all'], { fill: false });
    expect(pub.sections[0].rows[0]).not.toContain('interní');
    const adm = playersExport(season, [p], true).build(['all'], { fill: false });
    expect(adm.sections[0].rows[0]).toContain('interní');
  });

  it('CSV: group prefixed headers, decimal comma, BOM', () => {
    const csv = csvText(officialReport(season, data, false).sections[0]);
    const [head, first] = csv.slice(1).split('\r\n');
    expect(head.split(';').slice(10, 14)).toEqual(['Celkem body', 'Celkem umístění', 'Alfa 20.09.2030 body', 'Alfa 20.09.2030 umíst.']);
    expect(first.split(';')[14]).toBe('4,5');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });
});

describe('renderers', () => {
  it('PDF definition: repeated header rows, sections from a new page', () => {
    const r = standingsExport(season, data).build(['all', '12'], { fill: false });
    const def = pdfDefinition(r);
    const tables = (def.content as { table?: { headerRows: number; body: unknown[][] }; pageBreak?: string }[]).filter((c) => c.table);
    expect(tables).toHaveLength(2);
    expect(tables[0].table!.headerRows).toBe(2); // title + header
    expect(tables[1].pageBreak).toBe('before');
    expect(tables[0].table!.body[0]).toHaveLength(14); // RŽL ID left out
  });

  it('XLSX: a sheet per set, merged round headers, numbers stay numbers', async () => {
    const wb = await xlsxWorkbook(ExcelJS, standingsExport(season, data).build(['all', '12', '8'], { fill: true }));
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Celkové pořadí', 'HD12', 'HD8']);
    const off = await xlsxWorkbook(ExcelJS, officialReport(season, data, true));
    expect(off.worksheets).toHaveLength(1);
    const ws = off.worksheets[0];
    const merged = (ws as unknown as { _merges: Record<string, unknown> })._merges;
    expect(Object.keys(merged).length).toBeGreaterThan(0);
    const values = ws.getSheetValues().flat();
    expect(values).toContain(4.5);
  });

  it('sheet names are valid and unique', () => {
    const used = new Set<string>();
    expect(sheetName('a/b', used)).toBe('a-b');
    expect(sheetName('A/B', used)).toBe('A-B (2)');
    expect(sheetName('x'.repeat(40), used)).toHaveLength(31);
  });
});

describe('tableView', () => {
  it('applies column filters and the sort order like the table', () => {
    type R = { n: string; y: number };
    const rows: R[] = [{ n: 'b', y: 2015 }, { n: 'a', y: 2016 }, { n: 'c', y: 2015 }];
    const columns = [
      { key: 'n', title: 'Jméno', sorter: (a: R, b: R) => a.n.localeCompare(b.n) },
      { key: 'y', title: 'Nar.', filters: [{ text: '2015', value: 2015 }], onFilter: (v: unknown, r: R) => r.y === v },
    ];
    const v = tableView(rows, columns, { filters: { y: [2015] }, sorter: { columnKey: 'n', order: 'descend' } });
    expect(v.rows.map((r) => r.n)).toEqual(['c', 'b']);
    expect(v.filter).toEqual(['Nar.: 2015', 'řazeno: Jméno sestupně']);
    expect(tableView(rows, columns, emptyTableState<R>()).rows).toBe(rows);
  });
});
