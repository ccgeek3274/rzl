// Format-neutral report model: the same report renders to PDF (pdfmake), XLSX (ExcelJS) and CSV.
// Sizes are in pt (PDF and Excel fonts both use pt), colors are hex without '#'.

export type Align = 'left' | 'center' | 'right';

/** A piece of styled text in a heading line. */
export type Run = { text: string; size?: number; bold?: boolean; color?: string };

export type Cell = {
  v: string | number | null;
  bold?: boolean;
  size?: number;
  color?: string;
  fill?: string;
  align?: Align;
};
export type CellInput = Cell | string | number | null | undefined;

export type Column = {
  /** Header lines, bottom aligned in the header block. */
  head: string[];
  /** Width in pt (PDF); Excel width is derived from it. */
  width: number;
  align?: Align;
  /** false = data-only column (RŽL ID, links): in XLSX / CSV, not in PDF. */
  pdf?: boolean;
};

/** Header spanning several columns ("Celkem", a round: place + date), placed above the columns' own header line. */
export type Group = { from: number; span: number; lines: string[] };

export type Section = {
  /** Sheet name / file name part. */
  name: string;
  /** Heading above the table (repeated on every PDF page of the section). */
  title?: Run[];
  columns: Column[];
  groups?: Group[];
  rows: CellInput[][];
  /** Columns frozen in XLSX (rank + name). */
  freezeCols?: number;
};

export type Report = {
  /** File name without extension. */
  file: string;
  /** Heading lines at the top of the document / sheet. */
  head: Run[][];
  sections: Section[];
  landscape: boolean;
  /** Base font size (pt). */
  fontSize: number;
  /** All text bold (the official sheet). */
  bold?: boolean;
  /** Thin cell borders (new exports) vs. the borderless official sheet. */
  grid: boolean;
  /** PDF: every section from a new page. XLSX: every section on its own sheet (otherwise stacked in one sheet). */
  splitSections: boolean;
};

export const cell = (c: CellInput): Cell => (c != null && typeof c === 'object' ? c : { v: c ?? null });

/** Number of header rows: group lines + the columns' own line, or the tallest column header. */
export function headerHeight(s: Section): number {
  const g = Math.max(0, ...(s.groups ?? []).map((x) => x.lines.length + 1));
  return Math.max(g, ...s.columns.map((c) => c.head.length), 1);
}

/**
 * Header grid: rows × columns of text; a group occupies its lines in the rows above the bottom one
 * (`span` > 1 on the first cell of a merged range, null for the covered cells).
 */
export type HeaderCell = { text: string; span: number; group: boolean };
export function headerGrid(s: Section): (HeaderCell | null)[][] {
  const h = headerHeight(s);
  const grid: (HeaderCell | null)[][] = Array.from({ length: h }, () => s.columns.map(() => ({ text: '', span: 1, group: false })));
  s.columns.forEach((c, ci) => {
    c.head.forEach((t, i) => (grid[h - c.head.length + i][ci] = { text: t, span: 1, group: false }));
  });
  for (const g of s.groups ?? []) {
    g.lines.forEach((t, i) => {
      const row = h - 1 - g.lines.length + i;
      grid[row][g.from] = { text: t, span: g.span, group: true };
      for (let k = 1; k < g.span; k++) grid[row][g.from + k] = null;
    });
  }
  return grid;
}

/** Keep only the PDF columns (groups re-indexed; a group must not cross a removed column). */
export function pdfSection(s: Section): Section {
  const keep = s.columns.map((c) => c.pdf !== false);
  if (keep.every(Boolean)) return s;
  const idx = keep.map((k, i) => keep.slice(0, i).filter(Boolean).length);
  return {
    ...s,
    columns: s.columns.filter((_, i) => keep[i]),
    groups: s.groups?.filter((g) => keep[g.from]).map((g) => ({ ...g, from: idx[g.from] })),
    rows: s.rows.map((r) => r.filter((_, i) => keep[i])),
    freezeCols: s.freezeCols == null ? undefined : idx[Math.min(s.freezeCols, keep.length) - 1] + 1,
  };
}

/** ASCII file name part: "HD 14" → "HD14", "Dívky" → "Divky". */
export function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Excel sheet name (≤ 31 chars, no []:*?/\), unique within the workbook. */
export function sheetName(name: string, used: Set<string>): string {
  const base = name.replace(/[[\]:*?/\\]/g, '-').slice(0, 31) || 'List';
  let n = base;
  for (let i = 2; used.has(n.toLowerCase()); i++) n = `${base.slice(0, 28)} (${i})`;
  used.add(n.toLowerCase());
  return n;
}
