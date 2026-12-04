// "Podklady pro nezávislý výpočet": one XLSX that recalculates the standings from the source data with spreadsheet
// formulas (primarily for LibreOffice Calc; plain COUNTIFS / SUMIFS / INDEX / MATCH, so Excel works too).
//
// Formulas are written WITHOUT cached results and with "recalculate on load", so every number comes from the
// spreadsheet, not from the application. The application's own results sit next to them with a "Shoda" column.
import type ExcelJSNs from 'exceljs';
import { postupLabel, advances } from '../../../shared/postup';
import { seasonCategories, type Category } from '../../../shared/rzl';
import { crUrl, rzlId } from '../../../shared/text';
import type { CalcDataDto } from '../../../shared/types';

type Excel = typeof ExcelJSNs;
type Ws = ExcelJSNs.Worksheet;
type Wb = ExcelJSNs.Workbook;

const FONT = 'Arial';
const FILL = {
  head: 'FFE7E6E6', // source data
  calc: 'FFDDEBF7', // computed by a formula
  app: 'FFFCE4D6', // the application's result
  bad: 'FFFF9999',
  good: 'FFC6EFCE',
  counted: 'FFD9D9D9',
  pp: 'FFFFC7CE',
  kp: 'FFC6EFCE',
};
const OK = '✓';
const BAD = '✗';

/** Minimum age (start year − birth year) of each category, ascending (MATCH type 1 picks the last one ≤ age). */
function categoryAges(hd8: boolean): { id: Category; label: string; age: number }[] {
  const age: Record<Category, number> = { '8': 0, '10': hd8 ? 7 : 0, '12': 9, '14': 11, '16': 13, J: 15 };
  return seasonCategories(hd8)
    .map((c) => ({ ...c, age: age[c.id] }))
    .sort((a, b) => a.age - b.age);
}

const font = (bold = false) => ({ name: FONT, size: 10, bold });
const solid = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });
const f = (formula: string) => ({ formula });

type Col = { head: string; width: number; kind?: 'calc' | 'app' };

function header(ws: Ws, row: number, cols: Col[]) {
  cols.forEach((c, i) => {
    const cell = ws.getCell(row, i + 1);
    cell.value = c.head;
    cell.font = font(true);
    cell.fill = solid(c.kind === 'calc' ? FILL.calc : c.kind === 'app' ? FILL.app : FILL.head);
    cell.alignment = { vertical: 'bottom', wrapText: true };
    ws.getColumn(i + 1).width = c.width;
  });
  ws.getRow(row).height = 28;
}

function writeRow(ws: Ws, row: number, values: unknown[]) {
  values.forEach((v, i) => {
    const cell = ws.getCell(row, i + 1);
    cell.value = (v === '' || v === undefined ? null : v) as ExcelJSNs.CellValue;
    cell.font = font();
  });
}

/** Column letter (1 = A). */
const L = (n: number): string => (n <= 26 ? String.fromCharCode(64 + n) : L(Math.floor((n - 1) / 26)) + String.fromCharCode(65 + ((n - 1) % 26)));

function name(wb: Wb, sheet: string, col: number, from: number, to: number, id: string) {
  wb.definedNames.add(`'${sheet}'!$${L(col)}$${from}:$${L(col)}$${Math.max(from, to)}`, id);
}

function badRule(ws: Ws, ref: string, col: string, first: number) {
  ws.addConditionalFormatting({
    ref,
    rules: [{ type: 'expression', priority: 1, formulae: [`$${col}${first}="${BAD}"`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: FILL.bad } } } }],
  });
}

export function calcFileName(d: CalcDataDto): string {
  return `RZL_${d.season.startYear}_podklady_vypocet`;
}

export function calcWorkbook(ExcelJS: Excel, d: CalcDataDto, now = new Date()): Wb {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'RŽL';
  wb.calcProperties.fullCalcOnLoad = true;

  const players = d.players;
  const pById = new Map(players.map((p) => [p.id, p]));
  const tById = new Map(d.tournaments.map((t) => [t.id, t]));
  const rById = new Map(d.rounds.map((r) => [r.id, r]));
  const rounds = [...d.rounds].sort((a, b) => a.ordinal - b.ordinal);
  const cats = categoryAges(d.settings.hd8);

  // Sheet order: guide, overall, categories (oldest first), then the data the formulas work on.
  const guide = wb.addWorksheet('Návod');
  const overall = wb.addWorksheet('Celkem');
  const catSheets = seasonCategories(d.settings.hd8).map((c) => ({ c, ws: wb.addWorksheet(c.label) }));
  const hs = wb.addWorksheet('Hráči');
  const vs = wb.addWorksheet('Výsledky');
  const ns = wb.addWorksheet('Nastavení');

  // ───────────── Nastavení ─────────────
  ns.getColumn(1).width = 34;
  ns.getColumn(2).width = 16;
  ns.getColumn(3).width = 16;
  ns.getColumn(4).width = 60;
  ns.getCell('A1').value = `Nastavení sezóny ${d.season.name}`;
  ns.getCell('A1').font = { name: FONT, size: 12, bold: true };
  writeRow(ns, 3, ['Rok začátku sezóny', d.season.startYear, '', 'Kategorie se počítají z věku = rok začátku sezóny − rok narození.']);
  writeRow(ns, 4, ['Započítává se nejlepších výsledků', d.settings.bestN, '', 'Při rovnosti bodů rozhoduje menší součet umístění započtených výsledků.']);
  ns.getCell('B3').fill = solid(FILL.head);
  ns.getCell('B4').fill = solid(FILL.head);
  wb.definedNames.add(`'Nastavení'!$B$3`, 'Rok');
  wb.definedNames.add(`'Nastavení'!$B$4`, 'PocetVysledku');
  header(ns, 6, [
    { head: 'Turnaj', width: 34 },
    { head: 'Násobek bodů', width: 16 },
    { head: 'Přičíst', width: 16 },
    { head: 'Body za kolo = násobek × body v turnaji + přičíst. Pořadí řádků = pořadí turnajů v kole (A, B, C).', width: 60 },
  ]);
  const groups = ['A', 'B', 'C'] as const;
  groups.forEach((g, i) => writeRow(ns, 7 + i, [g, d.settings.scoring[g].mult, d.settings.scoring[g].add]));
  name(wb, 'Nastavení', 1, 7, 9, 'Skupiny');
  name(wb, 'Nastavení', 2, 7, 9, 'Nasobek');
  name(wb, 'Nastavení', 3, 7, 9, 'Pricist');
  header(ns, 11, [
    { head: 'Kategorie', width: 34 },
    { head: 'Věk od', width: 16 },
    { head: 'Postupová místa na KP', width: 16 },
    { head: 'Kategorie = poslední řádek, jehož „věk od“ je ≤ věku hráče.', width: 60 },
  ]);
  cats.forEach((c, i) =>
    writeRow(ns, 12 + i, [c.label, c.age, advances(c.id) ? (d.settings.kp[c.id] ?? 0) : '', advances(c.id) ? '' : 'Junioři nepostupují.'])
  );
  const catLast = 12 + cats.length - 1;
  name(wb, 'Nastavení', 1, 12, catLast, 'KatNazev');
  name(wb, 'Nastavení', 2, 12, catLast, 'KatVek');
  name(wb, 'Nastavení', 3, 12, catLast, 'KatMista');

  // ───────────── Výsledky (one row per tournament row) ─────────────
  const vCols: Col[] = [
    { head: 'Kolo', width: 6 }, // A
    { head: 'Místo', width: 16 }, // B
    { head: 'Turnaj', width: 7 }, // C
    { head: 'chess-results', width: 11 }, // D
    { head: 'St. č.', width: 6 }, // E
    { head: 'Jméno v turnaji', width: 26 }, // F
    { head: 'LOK v turnaji', width: 9 }, // G
    { head: 'Oddíl v turnaji', width: 24 }, // H
    { head: 'Pořadí v turnaji', width: 9 }, // I
    { head: 'Body v turnaji', width: 8 }, // J
    { head: 'Ruční oprava', width: 20 }, // K
    { head: 'Hráč (RŽL ID)', width: 9 }, // L
    { head: 'Vyřazen', width: 8 }, // M
    { head: 'Region hráče', width: 9, kind: 'calc' }, // N
    { head: 'Počítá se', width: 7, kind: 'calc' }, // O
    { head: 'Proč se nepočítá', width: 18, kind: 'calc' }, // P
    { head: 'Klíč v kole', width: 8, kind: 'calc' }, // Q
    { head: 'Umístění v kole', width: 9, kind: 'calc' }, // R
    { head: 'Body RŽL', width: 7, kind: 'calc' }, // S
    { head: 'Klíč výsledku', width: 10, kind: 'calc' }, // T
    { head: 'Pořadí výsledku u hráče', width: 10, kind: 'calc' }, // U
    { head: 'Započteno', width: 9, kind: 'calc' }, // V
    { head: 'Aplikace: umístění', width: 10, kind: 'app' }, // W
    { head: 'Aplikace: započteno', width: 10, kind: 'app' }, // X
    { head: 'Shoda', width: 7, kind: 'app' }, // Y
  ];
  header(vs, 1, vCols);
  const vLast = 1 + d.entries.length;
  d.entries.forEach((e, i) => {
    const r = i + 2;
    const t = tById.get(e.tournamentId)!;
    const round = rById.get(t.roundId)!;
    const fix = [
      e.crRank != null ? `pořadí ${e.crRank} → ${e.rank}` : '',
      e.crPoints != null ? `body ${String(e.crPoints).replace('.', ',')} → ${String(e.points).replace('.', ',')}` : '',
    ]
      .filter(Boolean)
      .join('; ');
    writeRow(vs, r, [
      round.ordinal,
      round.place,
      t.grp,
      { text: String(t.tnr), hyperlink: crUrl(t.tnr) },
      e.snr,
      e.crName,
      e.crLokId,
      e.crClub,
      e.rank,
      e.points,
      fix,
      e.playerId != null ? rzlId(e.playerId) : '',
      e.excluded ? 'ano' : '',
      f(`IF(L${r}="","",IFERROR(INDEX(H_Region,MATCH(L${r},H_Id,0)),"?"))`),
      f(`IF(AND(L${r}<>"",M${r}<>"ano",N${r}="ano"),1,0)`),
      f(`IF(O${r}=1,"",IF(L${r}="","nepřiřazený řádek",IF(M${r}="ano","vyřazen",IF(N${r}="ne","hráč mimo region","region nerozhodnut"))))`),
      f(`IF(O${r}=1,MATCH(C${r},Skupiny,0)*1000+I${r},"")`),
      f(`IF(O${r}=1,COUNTIFS(V_Kolo,A${r},V_Pocita,1,V_KlicKolo,"<="&Q${r}),"")`),
      f(`IF(O${r}=1,INDEX(Nasobek,MATCH(C${r},Skupiny,0))*J${r}+INDEX(Pricist,MATCH(C${r},Skupiny,0)),"")`),
      f(`IF(O${r}=1,S${r}*10000-R${r},"")`),
      f(`IF(O${r}=1,1+COUNTIFS(V_Hrac,L${r},V_Pocita,1,V_KlicVys,">"&T${r})+COUNTIFS(V_Hrac,L${r},V_Pocita,1,V_KlicVys,T${r},V_Kolo,"<"&A${r}),"")`),
      f(`IF(O${r}=1,IF(U${r}<=PocetVysledku,1,0),0)`),
      e.appPlacement ?? '',
      e.appCounted ? 1 : 0,
      f(`IF(AND(R${r}&""=W${r}&"",V${r}=X${r}),"${OK}","${BAD}")`),
    ]);
    vs.getCell(r, 4).font = { ...font(), color: { argb: 'FF0563C1' }, underline: true };
  });
  name(wb, 'Výsledky', 1, 2, vLast, 'V_Kolo');
  name(wb, 'Výsledky', 12, 2, vLast, 'V_Hrac');
  name(wb, 'Výsledky', 15, 2, vLast, 'V_Pocita');
  name(wb, 'Výsledky', 17, 2, vLast, 'V_KlicKolo');
  name(wb, 'Výsledky', 18, 2, vLast, 'V_Umisteni');
  name(wb, 'Výsledky', 19, 2, vLast, 'V_BodyRZL');
  name(wb, 'Výsledky', 20, 2, vLast, 'V_KlicVys');
  name(wb, 'Výsledky', 22, 2, vLast, 'V_Zapocteno');
  name(wb, 'Výsledky', 25, 2, vLast, 'V_Shoda');
  vs.views = [{ state: 'frozen', xSplit: 0, ySplit: 1 }];
  vs.autoFilter = `A1:Y${Math.max(2, vLast)}`;
  badRule(vs, `Y2:Y${Math.max(2, vLast)}`, 'Y', 2);

  // ───────────── Hráči (all computations per player) ─────────────
  const hCols: Col[] = [
    { head: 'RŽL ID', width: 8 }, // A
    { head: 'Jméno', width: 26 }, // B
    { head: 'D', width: 4 }, // C
    { head: 'Nar.', width: 6 }, // D
    { head: 'LOK', width: 8 }, // E
    { head: 'Oddíl', width: 24 }, // F
    { head: 'Region', width: 8 }, // G
    { head: 'Region podle', width: 12 }, // H
    { head: 'Přímý postup', width: 12 }, // I
    { head: 'Elo (PP)', width: 7 }, // J
    { head: 'Kategorie', width: 9, kind: 'calc' }, // K
    { head: 'Turnajů', width: 7, kind: 'calc' }, // L
    { head: 'Body', width: 7, kind: 'calc' }, // M
    { head: 'Součet umístění', width: 9, kind: 'calc' }, // N
    { head: 'Klíč pořadí', width: 11, kind: 'calc' }, // O
    { head: 'Pořadí celkem', width: 8, kind: 'calc' }, // P
    { head: 'Pořadí v kategorii', width: 9, kind: 'calc' }, // Q
    { head: 'Kandidát na postupové místo', width: 11, kind: 'calc' }, // R
    { head: 'Postupové místo', width: 9, kind: 'calc' }, // S
  ];
  header(hs, 1, hCols);
  const hLast = 1 + players.length;
  players.forEach((p, i) => {
    const r = i + 2;
    writeRow(hs, r, [
      rzlId(p.id),
      p.name,
      p.gender === 'F' ? 'D' : '',
      p.birthYear,
      p.lokId,
      p.club ?? '',
      p.region === 'in' ? 'ano' : p.region === 'out' ? 'ne' : 'nerozhodnuto',
      p.regionBy === 'player' ? 'ručně u hráče' : p.regionBy === 'club' ? 'oddíl' : '',
      postupLabel(p.postup),
      p.postupElo,
      f(`IF(D${r}="","",INDEX(KatNazev,MATCH(Rok-D${r},KatVek,1)))`),
      f(`COUNTIFS(V_Hrac,A${r},V_Pocita,1)`),
      f(`SUMIFS(V_BodyRZL,V_Hrac,A${r},V_Zapocteno,1)`),
      f(`SUMIFS(V_Umisteni,V_Hrac,A${r},V_Zapocteno,1)`),
      f(`IF(L${r}>0,M${r}*100000-N${r},"")`),
      f(`IF(L${r}>0,1+COUNTIF(H_Klic,">"&O${r}),"")`),
      f(`IF(L${r}>0,1+COUNTIFS(H_Kat,K${r},H_Klic,">"&O${r}),"")`),
      f(`IF(AND(L${r}>0,C${r}<>"D",I${r}="",K${r}<>""),1,0)`),
      f(
        `IF(R${r}=1,IF(1+COUNTIFS(H_Kat,K${r},H_Kandidat,1,H_Klic,">"&O${r})<=IFERROR(INDEX(KatMista,MATCH(K${r},KatNazev,0))+0,0),"KP",""),"")`
      ),
    ]);
  });
  name(wb, 'Hráči', 1, 2, hLast, 'H_Id');
  name(wb, 'Hráči', 7, 2, hLast, 'H_Region');
  name(wb, 'Hráči', 9, 2, hLast, 'H_PP');
  name(wb, 'Hráči', 11, 2, hLast, 'H_Kat');
  name(wb, 'Hráči', 12, 2, hLast, 'H_Turnaju');
  name(wb, 'Hráči', 13, 2, hLast, 'H_Body');
  name(wb, 'Hráči', 14, 2, hLast, 'H_SoucetUm');
  name(wb, 'Hráči', 15, 2, hLast, 'H_Klic');
  name(wb, 'Hráči', 16, 2, hLast, 'H_Poradi');
  name(wb, 'Hráči', 17, 2, hLast, 'H_PoradiKat');
  name(wb, 'Hráči', 18, 2, hLast, 'H_Kandidat');
  name(wb, 'Hráči', 19, 2, hLast, 'H_KP');
  hs.views = [{ state: 'frozen', xSplit: 2, ySplit: 1 }];
  hs.autoFilter = `A1:S${Math.max(2, hLast)}`;

  // ───────────── standings sheets ─────────────
  const shodaRefs: string[] = [`COUNTIF(V_Shoda,"${BAD}")`];
  const standings = (ws: Ws, title: string, rows: CalcDataDto['app'], cat: boolean) => {
    const first = 4;
    ws.getCell('A1').value = title;
    ws.getCell('A1').font = { name: FONT, size: 12, bold: true };
    ws.getCell('A2').value = cat
      ? 'Modře spočítáno vzorci z listů Hráči a Výsledky, oranžově výsledek aplikace. Postup: PP = přímý postup, KP = postupové místo.'
      : 'Modře spočítáno vzorci z listů Hráči a Výsledky, oranžově výsledek aplikace. PP = přímý postup.';
    ws.getCell('A2').font = { name: FONT, size: 9, italic: true };
    const m = (r: number) => `MATCH($B${r},H_Id,0)`;
    const cols: Col[] = [
      { head: 'Poř.', width: 5, kind: 'calc' },
      { head: 'RŽL ID', width: 8 },
      { head: 'Jméno', width: 26 },
      { head: 'D', width: 4 },
      { head: 'Nar.', width: 6 },
      { head: 'Oddíl', width: 22 },
      { head: 'Kat.', width: 8, kind: 'calc' },
      { head: 'Turnajů', width: 7, kind: 'calc' },
      { head: 'Body', width: 7, kind: 'calc' },
      { head: 'Součet umístění', width: 9, kind: 'calc' },
      { head: 'Postup', width: 13, kind: 'calc' },
      ...rounds.map((r) => ({ head: `${r.ordinal}. ${r.place}`, width: 9, kind: 'calc' as const })),
      { head: 'Aplikace: poř.', width: 8, kind: 'app' },
      { head: 'Aplikace: body', width: 8, kind: 'app' },
      { head: 'Aplikace: součet um.', width: 9, kind: 'app' },
      ...(cat ? [{ head: 'Aplikace: KP', width: 8, kind: 'app' as const }] : []),
      { head: 'Shoda', width: 7, kind: 'app' },
    ];
    header(ws, first - 1, cols);
    const rc = 12; // first round column
    const ac = rc + rounds.length; // first app column
    const shodaCol = ac + (cat ? 4 : 3);
    rows.forEach((a, i) => {
      const r = first + i;
      const p = pById.get(a.playerId)!;
      const rank = cat ? 'H_PoradiKat' : 'H_Poradi';
      const postup = cat
        ? `IF(INDEX(H_PP,${m(r)})<>"","PP "&INDEX(H_PP,${m(r)}),INDEX(H_KP,${m(r)}))`
        : `IF(INDEX(H_PP,${m(r)})<>"","PP "&INDEX(H_PP,${m(r)}),"")`;
      const appRank = cat ? a.catRank : a.rank;
      const kpCheck = cat ? `,INDEX(H_KP,${m(r)})&""=${L(ac + 3)}${r}&""` : '';
      writeRow(ws, r, [
        f(`INDEX(${rank},${m(r)})`),
        rzlId(p.id),
        p.name,
        p.gender === 'F' ? 'D' : '',
        p.birthYear,
        p.club ?? '',
        f(`INDEX(H_Kat,${m(r)})`),
        f(`INDEX(H_Turnaju,${m(r)})`),
        f(`INDEX(H_Body,${m(r)})`),
        f(`INDEX(H_SoucetUm,${m(r)})`),
        f(postup),
        ...rounds.map((rd) => f(`IF(COUNTIFS(V_Hrac,$B${r},V_Kolo,${rd.ordinal},V_Pocita,1)=0,"",SUMIFS(V_BodyRZL,V_Hrac,$B${r},V_Kolo,${rd.ordinal},V_Pocita,1))`)),
        appRank || '',
        a.total,
        a.placementSum,
        ...(cat ? [a.kp ? 'KP' : ''] : []),
        f(`IF(AND($A${r}&""=${L(ac)}${r}&"",$I${r}=${L(ac + 1)}${r},$J${r}=${L(ac + 2)}${r}${kpCheck}),"${OK}","${BAD}")`),
      ]);
      ws.getCell(r, 3).font = font(true);
    });
    const last = Math.max(first, first + rows.length - 1);
    // Counted round results: grey and bold.
    rounds.forEach((rd, i) => {
      const col = L(rc + i);
      ws.addConditionalFormatting({
        ref: `${col}${first}:${col}${last}`,
        rules: [
          {
            type: 'expression',
            priority: 2,
            formulae: [`COUNTIFS(V_Hrac,$B${first},V_Kolo,${rd.ordinal},V_Zapocteno,1)>0`],
            style: { font: { bold: true }, fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: FILL.counted } } },
          },
        ],
      });
    });
    ws.addConditionalFormatting({
      ref: `K${first}:K${last}`,
      rules: [
        { type: 'expression', priority: 3, formulae: [`LEFT($K${first},2)="PP"`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: FILL.pp } } } },
        { type: 'expression', priority: 4, formulae: [`$K${first}="KP"`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: FILL.kp } } } },
      ],
    });
    badRule(ws, `${L(shodaCol)}${first}:${L(shodaCol)}${last}`, L(shodaCol), first);
    ws.views = [{ state: 'frozen', xSplit: 3, ySplit: first - 1 }];
    ws.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
    shodaRefs.push(`COUNTIF('${ws.name}'!$${L(shodaCol)}$${first}:$${L(shodaCol)}$${last},"${BAD}")`);
  };
  standings(overall, `Celkové pořadí ${d.season.name}`, d.app, false);
  for (const { c, ws } of catSheets) standings(ws, `Pořadí ${d.season.name} – ${c.label}`, d.app.filter((a) => a.category === c.id), true);

  // ───────────── Návod ─────────────
  guide.pageSetup = { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  guide.getColumn(1).width = 30;
  guide.getColumn(2).width = 110;
  const lines: [string, string | { formula: string }][] = [
    ['', ''],
    ['Rozdílů oproti aplikaci', f(shodaRefs.join('+'))],
    ['Hráčů v celkovém pořadí', f(`COUNT(H_Poradi)`)],
    ['Řádků turnajů', f(`ROWS(V_Kolo)`)],
    ['Vytvořeno', `${now.getDate()}. ${now.getMonth() + 1}. ${now.getFullYear()} z aplikace RŽL`],
    ['', ''],
    ['K čemu sešit je', 'Pořadí je tu spočítané znovu běžnými vzorci tabulkového procesoru přímo z podkladů. Aplikace dodala jen data (oranžové sloupce jsou její výsledek pro porovnání).'],
    ['Otevření', 'Primárně LibreOffice Calc (funguje i Excel). Vzorce se spočítají při otevření. Kdyby byly buňky prázdné: Data → Spočítat → Přepočítat bezpodmínečně (Ctrl+Shift+F9).'],
    ['Barvy záhlaví', 'Šedé = podklady (data z turnajů a rozhodnutí). Modré = spočítáno vzorcem. Oranžové = výsledek aplikace a sloupec Shoda (✓ / ✗, rozdíl červeně).'],
    ['', ''],
    ['List Výsledky', 'Každý řádek každého turnaje sezóny tak, jak je na chess-results (číslo turnaje je odkaz). Ručně zadané: přiřazený hráč (RŽL ID), Vyřazen, Ruční oprava (původní hodnota z chess-results → použitá).'],
    ['List Hráči', 'Hráči sezóny a rozhodnutí o nich: region (podle oddílu, nebo ručně u hráče), přímý postup a Elo, podle kterého byl.'],
    ['List Nastavení', 'Parametry sezóny: body za turnaje A/B/C, počet započtených výsledků, hranice kategorií, postupová místa. Změna se hned promítne do celého sešitu.'],
    ['', ''],
    ['Pravidla (vzorce)', ''],
    ['1. Počítá se', 'Řádek se počítá, když je přiřazen hráči, hráč patří do regionu a řádek není vyřazen (Výsledky, sloupce N–P).'],
    ['2. Umístění v kole', 'Jen počítané řádky; nejdřív turnaj A podle pořadí v turnaji, pak B, pak C. Klíč v kole = pořadí skupiny × 1000 + pořadí v turnaji; umístění = počet počítaných řádků kola s klíčem ≤ vlastní (sloupce Q–R).'],
    ['3. Body RŽL', 'Násobek × body v turnaji + přičíst podle skupiny z Nastavení (sloupec S).'],
    ['4. Započtené výsledky', 'U každého hráče se výsledky seřadí podle bodů RŽL, při rovnosti podle lepšího umístění (a dřívějšího kola); započte se prvních N (sloupce T–V).'],
    ['5. Pořadí', 'Body = součet započtených bodů, při rovnosti rozhoduje menší součet umístění. Klíč pořadí = body × 100000 − součet umístění; pořadí = 1 + počet hráčů s vyšším klíčem (shodný klíč = dělené místo). Hráč bez výsledku (přímý postup, ještě nehrál) je bez pořadí.'],
    ['6. Kategorie', 'Věk = rok začátku sezóny − rok narození; kategorie = poslední řádek tabulky kategorií s „věk od“ ≤ věk. Pořadí v kategorii = 1 + počet hráčů téže kategorie s vyšším klíčem.'],
    ['7. Postupová místa (KP)', 'Kandidát = hrál, chlapec, bez přímého postupu. Postupové místo má kandidát, kterého v kategorii předstihne méně kandidátů, než je postupových míst (při rovnosti na posledním místě postupují všichni shodní). Junioři nepostupují.'],
    ['', ''],
    ['Jak hledat rozdíl', 'Ve sloupci Shoda filtrem vyberte ✗. Na listu Výsledky lze libovolný řádek porovnat s chess-results přes odkaz v čísle turnaje.'],
  ];
  guide.getCell('A1').value = `RŽL ${d.season.name} – podklady pro nezávislý výpočet pořadí`;
  guide.getCell('A1').font = { name: FONT, size: 14, bold: true };
  lines.forEach(([k, v], i) => {
    const r = i + 2;
    guide.getCell(r, 1).value = k || null;
    guide.getCell(r, 1).font = font(true);
    guide.getCell(r, 2).value = (v === '' ? null : v) as ExcelJSNs.CellValue;
    guide.getCell(r, 2).font = font(k === 'Rozdílů oproti aplikaci');
    guide.getCell(r, 2).alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
    guide.getCell(r, 1).alignment = { vertical: 'top' };
  });
  guide.addConditionalFormatting({
    ref: 'B3',
    rules: [
      { type: 'expression', priority: 1, formulae: ['$B$3=0'], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: FILL.good } } } },
      { type: 'expression', priority: 2, formulae: ['$B$3>0'], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: FILL.bad } } } },
    ],
  });
  return wb;
}

/** Downloads the source data of a season and builds the workbook (ExcelJS loads only now). */
export async function calcExportFile(d: CalcDataDto): Promise<{ name: string; data: Blob }> {
  const mod = await import('exceljs');
  const ExcelJS = ((mod as { default?: Excel }).default ?? mod) as Excel;
  const buf = await calcWorkbook(ExcelJS, d).xlsx.writeBuffer();
  return { name: `${calcFileName(d)}.xlsx`, data: new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) };
}
