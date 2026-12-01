// Report builders (pure): official sheets in the layout of the league's PDF, and exports of the app's tabs.
import { CATEGORIES, rankRows, seasonCategories, type StandingRow } from '../../../shared/rzl';
import type { RoundDto, SeasonDto, SeasonPlayerDto, StandingDto, TournamentDto } from '../../../shared/types';
import { rzlId } from '../../../shared/text';
import type { Cell, CellInput, Column, Group, Report, Run, Section } from './model';
import { slug } from './model';
import { isEloPostup, POSTUP_KINDS, postupLabel } from '../../../shared/postup';

export type StandingsData = { rounds: RoundDto[]; bestN: number; rows: StandingDto[] };
type SeasonInfo = Pick<SeasonDto, 'name' | 'startYear' | 'settings'>;

/** Name background as in the league's sheet: boys blue, girls yellow. */
export const FILL = { M: '99CCFF', F: 'FFFF00', H8: '66FF66', D8: 'FF99CC', PP: 'FF0000', KP: '00FF00' } as const;
const RED = 'FF0000';
/** Elo of a direct advancement by the list of 1.2. (1.10. is red). */
const GREEN = '00A651';
/** The same in the web table (softer). */
/** Softer than the print colors: the name (dark, bold) stays readable on screen. */
export const FILL_WEB: Record<string, string> = { M: '#dcecff', F: '#fff5b1' };
/** Name fill on screen: direct advancement red, advancement place green, else boys blue / girls yellow. */
export const nameFillWeb = (r: { gender: string | null; postup?: string | null; kp?: boolean }): string | undefined =>
  r.postup ? '#ffd6d6' : r.kp ? '#c9f2b0' : FILL_WEB[r.gender ?? ''];

/** "HD 14" → "HD14" (sheet / file names, the official sheet). */
const compact = (label: string) => label.replace(/^HD /, 'HD');
const catLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id;
/** Column "D" as in the official sheet: D for girls, H8 / D8 in the youngest category (green / pink), boys empty. */
const genderMark = (r: { gender: string | null; category: string | null }, fill: boolean): Cell => {
  const u8 = r.category === '8';
  const v = u8 ? (r.gender === 'F' ? 'D8' : 'H8') : r.gender === 'F' ? 'D' : '';
  return { v, fill: fill && u8 ? (r.gender === 'F' ? FILL.D8 : FILL.H8) : undefined };
};
const nameFill = (g: string | null) => (g === 'M' ? FILL.M : g === 'F' ? FILL.F : undefined);
const pad2 = (n: number) => String(n).padStart(2, '0');
/** 2025-09-20 → 20.09.2025 (official sheet). */
export const dateLong = (d: string | null) => (d ? d.split('-').reverse().join('.') : '');
export const today = (now = new Date()) => `${now.getDate()}.${now.getMonth() + 1}.${now.getFullYear()}`;
const seasonLong = (s: SeasonInfo) => `${s.startYear}/${s.startYear + 1}`;

// Czech numerals for "započítáno pět nejlepších výsledků z devíti turnajů".
const NOM = ['', 'jeden', 'dva', 'tři', 'čtyři', 'pět', 'šest', 'sedm', 'osm', 'devět', 'deset', 'jedenáct', 'dvanáct'];
const GEN = ['', 'jednoho', 'dvou', 'tří', 'čtyř', 'pěti', 'šesti', 'sedmi', 'osmi', 'devíti', 'deseti', 'jedenácti', 'dvanácti'];
export function countedText(bestN: number, rounds: number): string {
  const n = NOM[bestN] ?? String(bestN);
  const of = rounds === 1 ? 'z jednoho turnaje' : `z ${GEN[rounds] ?? rounds} turnajů`;
  if (bestN === 1) return `započítán jeden nejlepší výsledek ${of}`;
  if (bestN <= 4) return `započítány ${n} nejlepší výsledky ${of}`;
  return `započítáno ${n} nejlepších výsledků ${of}`;
}

const playedRounds = (d: StandingsData) => d.rounds.filter((rd) => d.rows.some((r) => r.results[rd.id]));
const isFinal = (d: StandingsData) => d.rounds.length > 0 && playedRounds(d).length === d.rounds.length;
const stateLabel = (d: StandingsData) => {
  const played = playedRounds(d);
  return isFinal(d) ? 'Konečné pořadí' : `Průběžné pořadí po ${played.length}. kole`;
};

/** Rows of one ranking: overall, a category or girls – filtered and re-ranked like the Pořadí tab. */
export function rankedRows(rows: StandingDto[], set: string): StandingDto[] {
  if (set === 'all') return rows;
  const out = rows.filter((r) => (set === 'girls' ? r.gender === 'F' : r.category === set)).map((r) => ({ ...r }));
  rankRows(out as unknown as StandingRow[]);
  return out;
}

// ─────────────────────────── official sheets (legacy layout) ───────────────────────────

/**
 * The league's sheet (RZL_YYYY.pdf / RZL_YYYY_kategorie.pdf): rank, name (blue / yellow; red = direct advancement,
 * green = advancement place – category sheet only), "Rapid ELO" (= RŽL Elo), ELO (only for a direct advancement: the Elo
 * it was based on, red = list of 1.10., green = 1.2.; MČech / MČR as text), club, LOK, D / H8 / D8, born (2 digits),
 * category, tournaments, totals and every round (counted results large, the others small).
 */
export function officialReport(season: SeasonInfo, d: StandingsData, byCategory: boolean): Report {
  const rounds = [...d.rounds].sort((a, b) => a.ordinal - b.ordinal);
  const columns: Column[] = [
    { head: ['Pořadí'], width: 24, align: 'center' },
    { head: ['Jméno'], width: 104, align: 'left' },
    { head: ['Rapid', 'ELO'], width: 24, align: 'center' },
    { head: ['ELO'], width: 22, align: 'center' },
    { head: ['Oddíl'], width: 50, align: 'left' },
    { head: ['Reg.číslo'], width: 34, align: 'center' },
    { head: ['D'], width: 16, align: 'center' },
    { head: ['Nar.'], width: 14, align: 'center' },
    { head: ['Kat.'], width: 14, align: 'center' },
    { head: ['Poč.', 'tur.'], width: 15, align: 'center' },
    { head: ['body'], width: 22, align: 'center' },
    { head: ['umístění'], width: 30, align: 'center' },
    ...rounds.flatMap((): Column[] => [
      { head: ['body'], width: 21, align: 'center' },
      { head: ['umíst.'], width: 22, align: 'center' },
    ]),
  ];
  const groups: Group[] = [
    { from: 10, span: 2, lines: ['Celkem'] },
    ...rounds.map((rd, i) => ({ from: 12 + 2 * i, span: 2, lines: [rd.place, dateLong(rd.date)] })),
  ];
  const y = season.startYear;
  const ppElo = (r: StandingDto): CellInput => {
    if (!r.postup) return null;
    if (isEloPostup(r.postup)) return { v: r.postupElo, color: r.postup === '1.10' ? RED : GREEN };
    return { v: postupLabel(r.postup), size: 5.5 };
  };
  const row = (r: StandingDto): CellInput[] => {
    return [
      r.rank || null,
      { v: r.name, bold: true, fill: r.postup ? FILL.PP : byCategory && r.kp ? FILL.KP : nameFill(r.gender) },
      r.rzlElo,
      ppElo(r),
      r.club,
      r.lokId,
      genderMark(r, true),
      r.birthYear ? pad2(r.birthYear % 100) : '?',
      r.category ?? '?',
      r.nTournaments,
      { v: r.total, bold: true },
      r.placementSum,
      ...rounds.flatMap((rd): CellInput[] => {
        const x = r.results[rd.id];
        if (!x) return [null, null];
        const style = x.counted ? { bold: true, size: 8, color: RED } : { size: 5.5, color: RED };
        return [{ v: x.points, ...style }, { v: x.placement, ...style }];
      }),
    ];
  };
  const base = { columns, groups, freezeCols: 2 };
  const sections: Section[] = byCategory
    ? seasonCategories(season.settings.hd8).map((c) => ({
        ...base,
        name: compact(c.label),
        title: [{ text: `Kategorie ${compact(c.label)}`, bold: true, size: 8 }],
        rows: rankedRows(d.rows, c.id).map(row),
      }))
    : [{ ...base, name: 'Pořadí', rows: d.rows.map(row) }];
  return {
    file: `RZL_${season.startYear}${byCategory ? '_kategorie' : ''}`,
    head: [
      [{ text: `Regionální žákovská liga  ${seasonLong(season)}`, size: 16, bold: true }],
      [
        { text: stateLabel(d), size: 13, bold: true },
        { text: ` - ${countedText(d.bestN, d.rounds.length)}`, size: 8, bold: true },
      ],
      [{ text: `Přímý postup ELO k 1.10.${y}`, size: 7, bold: true, color: RED }],
      [{ text: `Přímý postup ELO k 1.2.${y + 1}`, size: 7, bold: true, color: GREEN }],
      ...(d.rows.some((r) => r.postup === 'mcech' || r.postup === 'mcr') ? [[{ text: 'Přímý postup MČech / MČR (ve sloupci ELO)', size: 7, bold: true, color: RED }]] : []),
      ...(byCategory && d.rows.some((r) => r.kp) ? [[{ text: 'Postupové místo na krajský přebor', size: 7, bold: true, color: GREEN }]] : []),
    ],
    sections: sections.filter((s) => s.rows.length),
    landscape: true,
    fontSize: 7,
    bold: true,
    grid: false,
    splitSections: false,
  };
}

// ─────────────────────────── exports of the tabs ───────────────────────────

export type ExportSet = { key: string; label: string };
export type TabExport = {
  sets: ExportSet[];
  /** Extra on/off choice shown in the dialog (players: only players of the region). */
  option?: { label: string; default: boolean };
  /** Report of the chosen sets (one section each); file name and heading for one file or one set. */
  build: (keys: string[], opts: { fill: boolean; option?: boolean }) => Report;
  /** The tab as currently shown (its filters and sort order), one section; offered only when the tab passes a view. */
  current?: (opts: { fill: boolean }) => Report;
};

/** What a tab shows right now: its rows in display order, a name for it and a readable description of the filters. */
export type TabView<T> = { rows: T[]; label: string; filter: string };
const viewSub = (v: TabView<unknown>) => (v.filter ? ` · ${v.filter}` : '');

const docHead = (title: string, sub: string): Run[][] => [[{ text: title, size: 14, bold: true }], [{ text: sub, size: 9, color: '595959' }]];
const tabReport = (file: string, head: Run[][], sections: Section[], landscape = true): Report => ({
  file,
  head,
  // One set: the document heading names it already.
  sections: sections.length === 1 ? [{ ...sections[0], title: undefined }] : sections,
  landscape,
  fontSize: 8,
  grid: true,
  splitSections: true,
});

/** Pořadí tab without the rounds: overall, categories, girls. */
export function standingsExport(season: SeasonInfo, d: StandingsData, view?: TabView<StandingDto>): TabExport {
  const sets: ExportSet[] = [
    { key: 'all', label: 'Celkové pořadí' },
    ...seasonCategories(season.settings.hd8).map((c) => ({ key: c.id, label: c.label })),
    { key: 'girls', label: 'Dívky' },
  ];
  const columns: Column[] = [
    { head: ['Poř.'], width: 26, align: 'right' },
    { head: ['Jméno'], width: 130 },
    { head: ['RŽL ID'], width: 40, pdf: false },
    { head: ['RŽL Elo'], width: 38, align: 'right' },
    { head: ['Rapid'], width: 34, align: 'right' },
    { head: ['Elo'], width: 34, align: 'right' },
    { head: ['Oddíl'], width: 90 },
    { head: ['Reg.č.'], width: 38, align: 'right' },
    { head: ['D'], width: 20, align: 'center' },
    { head: ['Nar.'], width: 32, align: 'center' },
    { head: ['Kat.'], width: 40, align: 'center' },
    { head: ['Turnajů'], width: 38, align: 'right' },
    { head: ['Body'], width: 34, align: 'right' },
    { head: ['Umíst.'], width: 36, align: 'right' },
    { head: ['Postup'], width: 58, align: 'center' },
  ];
  // "PP ELO 1.10." / "PP MČR" (direct advancement), "KP" (advancement place in the category).
  const postupText = (r: StandingDto) => (r.postup ? `PP ${POSTUP_KINDS.find((k) => k.id === r.postup)?.short ?? r.postup}` : r.kp ? 'KP' : null);
  const sub = `${stateLabel(d)}, ${countedText(d.bestN, d.rounds.length)} · stav k ${today()}`;
  const section = (label: string, rows: StandingDto[], fill: boolean): Section => ({
    name: compact(label),
    title: [{ text: label, size: 11, bold: true }],
    columns,
    freezeCols: 2,
    rows: rows.map((r) => [
      r.rank || null,
      { v: r.name, fill: fill ? nameFill(r.gender) : undefined },
      rzlId(r.playerId),
      r.rzlElo,
      r.lokRapidElo || null,
      r.lokElo || null,
      r.club,
      r.lokId,
      genderMark(r, fill),
      r.birthYear,
      r.category ? catLabel(r.category) : '?',
      r.nTournaments,
      { v: r.total, bold: true },
      r.placementSum,
      { v: postupText(r), bold: true, color: r.postup ? RED : r.kp ? GREEN : undefined },
    ]),
  });
  return {
    sets,
    build: (keys, { fill }) => {
      const sections = sets.filter((s) => keys.includes(s.key)).map((s) => section(s.label, rankedRows(d.rows, s.key), fill));
      const one = sections.length === 1 ? sets.find((s) => s.key === keys[0]) : undefined;
      return tabReport(
        `RZL_${slug(season.name)}_poradi${one ? `_${slug(one.key === 'all' ? 'celkove' : one.key === 'girls' ? 'divky' : compact(one.label))}` : ''}`,
        docHead(`Regionální žákovská liga ${seasonLong(season)}${one ? ` – ${one.label}` : ''}`, sub),
        sections,
        false
      );
    },
    current:
      view &&
      (({ fill }) =>
        tabReport(
          `RZL_${slug(season.name)}_poradi_vyber`,
          docHead(`Regionální žákovská liga ${seasonLong(season)} – ${view.label}`, sub + viewSub(view)),
          [section(view.label, view.rows, fill)],
          false
        )),
  };
}

/** Hráči tab: all players of the season, or by category. */
export function playersExport(season: SeasonInfo, all: SeasonPlayerDto[], admin: boolean, view?: TabView<SeasonPlayerDto>): TabExport {
  const cats = CATEGORIES.filter((c) => all.some((p) => p.category === c.id));
  const sets: ExportSet[] = [
    { key: 'all', label: 'Všichni hráči' },
    ...cats.map((c) => ({ key: c.id, label: c.label })),
    ...(all.some((p) => !p.category) ? [{ key: '?', label: 'Bez kategorie' }] : []),
  ];
  const allColumns: Column[] = [
    { head: ['Jméno'], width: 120 },
    { head: ['RŽL ID'], width: 38 },
    { head: ['LOK'], width: 36, align: 'right' },
    { head: ['D'], width: 20, align: 'center' },
    { head: ['Nar.'], width: 28, align: 'center' },
    { head: ['Kat.'], width: 36, align: 'center' },
    { head: ['Oddíl'], width: 90 },
    { head: ['Region'], width: 38, align: 'center' },
    { head: ['Turnajů'], width: 34, align: 'right' },
    { head: ['RŽL Elo'], width: 34, align: 'right' },
    { head: ['Elo ČR'], width: 32, align: 'right' },
    { head: ['Rapid ČR'], width: 40, align: 'right' },
    { head: ['FIDE std'], width: 38, align: 'right' },
    { head: ['FIDE rapid'], width: 44, align: 'right' },
    { head: ['FIDE blesk'], width: 44, align: 'right' },
    ...(admin ? [{ head: ['Poznámka'], width: 90, pdf: false }] : []),
  ];
  const region = (e: SeasonPlayerDto['eligibility']) => (e === 'in' ? 'ano' : e === 'out' ? 'ne' : '?');
  const REGION = allColumns.findIndex((c) => c.head[0] === 'Region');
  const playerRow = (p: SeasonPlayerDto, fill: boolean): CellInput[] => [
    { v: p.name, fill: fill ? nameFill(p.gender) : undefined },
    rzlId(p.id),
    p.lokId,
    genderMark(p, fill),
    p.birthYear,
    p.category ? catLabel(p.category) : '?',
    p.club,
    region(p.eligibility),
    p.tournaments,
    p.rzlElo,
    p.chesscz?.czeStdElo || null,
    p.chesscz?.czeRapidElo || null,
    p.chesscz?.fideStdElo || null,
    p.chesscz?.fideRapidElo || null,
    p.chesscz?.fideBlitzElo || null,
    ...(admin ? [p.note] : []),
  ];
  return {
    sets,
    option: { label: 'Jen hráči z regionu (bez hráčů mimo region a nerozhodnutých)', default: true },
    build: (keys, { fill, option: regionOnly = true }) => {
      const players = regionOnly ? all.filter((p) => p.eligibility === 'in') : all;
      // Only region players: the Region column would just say "ano".
      const keep = (_: unknown, i: number) => !regionOnly || i !== REGION;
      const columns = allColumns.filter(keep);
      const sections: Section[] = sets
        .filter((s) => keys.includes(s.key))
        .map((s) => ({
          name: compact(s.label),
          title: [{ text: s.label, size: 11, bold: true }],
          columns,
          freezeCols: 1,
          rows: players
            .filter((p) => s.key === 'all' || (s.key === '?' ? !p.category : p.category === s.key))
            .map((p) => playerRow(p, fill).filter(keep)),
        }));
      const one = sections.length === 1 ? sets.find((s) => s.key === keys[0]) : undefined;
      return tabReport(
        `RZL_${slug(season.name)}_hraci${one && one.key !== 'all' ? `_${slug(one.key === '?' ? 'bez-kategorie' : compact(one.label))}` : ''}`,
        docHead(`RŽL ${season.name} – hráči${one && one.key !== 'all' ? ` – ${one.label}` : ''}`, `${players.length} hráčů sezóny${regionOnly ? ' z regionu' : ''} · stav k ${today()}`),
        sections
      );
    },
    current:
      view &&
      (({ fill }) =>
        tabReport(
          `RZL_${slug(season.name)}_hraci_vyber`,
          docHead(`RŽL ${season.name} – hráči – ${view.label}`, `${view.rows.length} hráčů${viewSub(view)} · stav k ${today()}`),
          [{ name: compact(view.label), columns: allColumns, freezeCols: 1, rows: view.rows.map((p) => playerRow(p, fill)) }]
        )),
  };
}

/** Turnaje tab: rounds and their tournaments (player counts, chess-results links). */
export function tournamentsExport(season: SeasonInfo & { rounds: RoundDto[]; tournaments: TournamentDto[] }, crUrl: (tnr: number) => string): TabExport {
  const groups = ['A', 'B', 'C'];
  const columns: Column[] = [
    { head: ['Kolo'], width: 30, align: 'right' },
    { head: ['Datum'], width: 56, align: 'center' },
    { head: ['Místo'], width: 110 },
    ...groups.map((g) => ({ head: [`Turnaj ${g}`], width: 50, align: 'right' as const })),
    { head: ['Celkem'], width: 44, align: 'right' },
    ...groups.map((g) => ({ head: [`Odkaz ${g}`], width: 200, pdf: false })),
  ];
  const rows = [...season.rounds]
    .sort((a, b) => a.ordinal - b.ordinal)
    .map((r) => {
      const ts = groups.map((g) => season.tournaments.find((t) => t.roundId === r.id && t.grp === g));
      const count = (t?: TournamentDto) => (t?.status === 'fetched' ? (t.playerCount ?? 0) : null);
      const counts = ts.map(count);
      return [
        `${r.ordinal}.`,
        dateLong(r.date),
        r.place,
        ...counts.map((n, i) => (n == null && ts[i] ? 'nenačteno' : n)),
        counts.some((n) => n != null) ? counts.reduce<number>((a, n) => a + (n ?? 0), 0) : null,
        ...ts.map((t) => (t ? crUrl(t.tnr) : null)),
      ];
    });
  return {
    sets: [{ key: 'all', label: 'Turnaje' }],
    build: () =>
      tabReport(
        `RZL_${slug(season.name)}_turnaje`,
        docHead(`RŽL ${season.name} – turnaje`, `Počty hráčů v turnajích · stav k ${today()}`),
        [{ name: 'Turnaje', columns, rows, title: [{ text: 'Turnaje', size: 11, bold: true }] }],
        false
      ),
  };
}
