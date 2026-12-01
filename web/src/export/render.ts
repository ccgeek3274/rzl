// Report → PDF (pdfmake) / XLSX (ExcelJS) / CSV. The libraries are loaded only when exporting.
import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import type ExcelJSNs from 'exceljs';
import { fmtNum } from '../../../shared/text';
import { cell, headerGrid, headerHeight, pdfSection, sheetName, slug, type Cell, type Report, type Run, type Section } from './model';

export type Format = 'pdf' | 'xlsx' | 'csv';
export type OutFile = { name: string; data: Blob };

const GRID = 'BFBFBF';
const HEAD_FILL = 'EFEFEF';
const text = (v: Cell['v']) => (v == null ? '' : typeof v === 'number' ? fmtNum(v) : v);

// ─────────────────────────── PDF ───────────────────────────

const pdfRuns = (runs: Run[]) => runs.map((x) => ({ text: x.text, fontSize: x.size, bold: x.bold, color: x.color && `#${x.color}` }));

export function pdfDefinition(r: Report): TDocumentDefinitions {
  const margin = r.grid ? 28 : 20;
  const avail = (r.landscape ? 841.89 : 595.28) - 2 * margin;
  const pad = r.grid ? 2 : 1;
  const content: Content[] = r.head.map((line, i) => ({ text: pdfRuns(line), margin: [0, 0, 0, i === r.head.length - 1 ? 6 : 1] }));

  r.sections.forEach((s0, si) => {
    const s = pdfSection(s0);
    const n = s.columns.length;
    const sum = s.columns.reduce((a, c) => a + c.width, 0);
    const scale = Math.min(1, avail / sum);
    const widths = s.columns.map((c) => Math.max(4, c.width * scale - 2 * pad - (r.grid ? 0.5 : 0)));
    const noBorder = [false, false, false, false];
    const body: TableCell[][] = [];
    if (s.title) body.push([{ text: pdfRuns(s.title), colSpan: n, border: noBorder, margin: [0, si && !r.splitSections ? 8 : 0, 0, 2] }, ...Array(n - 1).fill({})]);
    for (const hr of headerGrid(s)) {
      body.push(
        hr.map((h, ci): TableCell =>
          h == null
            ? {}
            : {
                text: h.text,
                colSpan: h.span > 1 ? h.span : undefined,
                alignment: h.group || (s.columns[ci].align ?? 'left') !== 'left' ? 'center' : 'left',
                bold: true,
                fontSize: r.fontSize - (r.grid ? 0 : 0.5),
                fillColor: r.grid ? `#${HEAD_FILL}` : undefined,
                // a long place name ("Týnec nad Sázavou") wraps instead of running over the next round
                noWrap: !h.group,
              }
        )
      );
    }
    for (const row of s.rows) {
      body.push(
        row.map((c0, ci): TableCell => {
          const c = cell(c0);
          return {
            text: text(c.v),
            bold: c.bold,
            fontSize: c.size,
            color: c.color && `#${c.color}`,
            fillColor: c.fill && `#${c.fill}`,
            alignment: c.align ?? s.columns[ci].align ?? 'left',
            noWrap: true,
          };
        })
      );
    }
    content.push({
      table: { headerRows: (s.title ? 1 : 0) + headerHeight(s), keepWithHeaderRows: 1, dontBreakRows: true, widths, body },
      layout: {
        hLineWidth: (i: number) => (r.grid && i > (s.title ? 1 : 0) - 1 ? 0.4 : 0),
        vLineWidth: () => (r.grid ? 0.4 : 0),
        hLineColor: () => `#${GRID}`,
        vLineColor: () => `#${GRID}`,
        paddingLeft: () => pad,
        paddingRight: () => pad,
        paddingTop: () => (r.grid ? 1.5 : 0.6),
        paddingBottom: () => (r.grid ? 1 : 0.4),
      },
      pageBreak: r.splitSections && si > 0 ? 'before' : undefined,
    });
  });

  return {
    pageSize: 'A4',
    pageOrientation: r.landscape ? 'landscape' : 'portrait',
    pageMargins: [margin, margin, margin, margin],
    defaultStyle: { font: 'Roboto', fontSize: r.fontSize, bold: r.bold, lineHeight: 1.05 },
    info: { title: r.head[0]?.map((x) => x.text).join('') ?? r.file },
    footer: (page: number, pages: number) => ({ text: `${page} / ${pages}`, alignment: 'right', fontSize: 7, color: '#8c8c8c', margin: [0, 4, margin, 0] }),
    content,
  };
}

type PdfMake = { createPdf: (d: TDocumentDefinitions) => { getBlob(): Promise<Blob> } };
let pdfMakeLoad: Promise<PdfMake> | null = null;
function loadPdfMake(): Promise<PdfMake> {
  pdfMakeLoad ??= (async () => {
    const [{ default: pdfMake }, { default: vfs }] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')]);
    pdfMake.addVirtualFileSystem(vfs);
    return pdfMake as unknown as PdfMake;
  })().catch((e) => {
    pdfMakeLoad = null;
    throw e;
  });
  return pdfMakeLoad;
}

export async function toPdf(r: Report): Promise<Blob> {
  return (await loadPdfMake()).createPdf(pdfDefinition(r)).getBlob();
}

// ─────────────────────────── XLSX ───────────────────────────

type Excel = typeof ExcelJSNs;
type Ws = ExcelJSNs.Worksheet;
const argb = (hex: string) => `FF${hex}`;
const FONT = 'Arial';

function writeRuns(ws: Ws, row: number, runs: Run[], baseSize: number) {
  ws.getCell(row, 1).value = { richText: runs.map((x) => ({ text: x.text, font: { name: FONT, size: x.size ?? baseSize, bold: x.bold, color: x.color ? { argb: argb(x.color) } : undefined } })) };
  ws.getRow(row).height = Math.max(...runs.map((x) => x.size ?? baseSize)) * 1.35;
}

/** Writes a section at `row`; returns the first free row and the header rows. */
function writeSection(ws: Ws, r: Report, s: Section, row: number): { next: number; headFrom: number; headTo: number } {
  const border = r.grid ? { style: 'thin' as const, color: { argb: argb(GRID) } } : undefined;
  const borders = border && { top: border, left: border, bottom: border, right: border };
  if (s.title) writeRuns(ws, row++, s.title, r.fontSize);
  const headFrom = row;
  for (const hr of headerGrid(s)) {
    // merged cells do not grow in Excel: give a long group text ("Týnec nad Sázavou") two lines
    const lines = Math.max(1, ...hr.map((h, ci) => {
      if (!h?.text || !h.group) return 1;
      const w = s.columns.slice(ci, ci + h.span).reduce((a, c) => a + c.width, 0);
      return Math.ceil((h.text.length * r.fontSize * 0.55) / w);
    }));
    ws.getRow(row).height = Math.min(3, lines) * r.fontSize * 1.4 + 2;
    hr.forEach((h, ci) => {
      if (!h) return; // covered by a merged group cell (getCell would return the master and overwrite its style)
      const c = ws.getCell(row, ci + 1);
      c.value = h.text || null;
      if (h.span > 1) ws.mergeCells(row, ci + 1, row, ci + h.span);
      c.font = { name: FONT, size: r.fontSize, bold: true };
      c.alignment = { horizontal: h.group || (s.columns[ci].align ?? 'left') !== 'left' ? 'center' : 'left', vertical: 'bottom', wrapText: h.group };
      if (r.grid) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(HEAD_FILL) } };
      if (borders) c.border = borders;
    });
    row++;
  }
  const headTo = row - 1;
  for (const data of s.rows) {
    ws.getRow(row).height = Math.max(r.fontSize, ...data.map((c) => cell(c).size ?? 0)) * 1.45 + 1;
    data.forEach((c0, ci) => {
      const v = cell(c0);
      const c = ws.getCell(row, ci + 1);
      c.value = v.v === '' ? null : v.v;
      c.font = { name: FONT, size: v.size ?? r.fontSize, bold: v.bold ?? r.bold, color: v.color ? { argb: argb(v.color) } : undefined };
      c.alignment = { horizontal: v.align ?? s.columns[ci].align ?? 'left', vertical: 'middle' };
      if (v.fill) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(v.fill) } };
      if (borders) c.border = borders;
    });
    row++;
  }
  return { next: row, headFrom, headTo };
}

function newSheet(wb: ExcelJSNs.Workbook, r: Report, name: string, used: Set<string>, columns: Section['columns']): Ws {
  const ws = wb.addWorksheet(sheetName(name, used), {
    pageSetup: {
      paperSize: 9,
      orientation: r.landscape ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });
  // Excel width unit ≈ one digit of the default font (~5.3 pt at 11 pt); our fonts are smaller.
  columns.forEach((c, i) => (ws.getColumn(i + 1).width = Math.max(3, (c.width / 5.3) * (r.fontSize / 8) * 1.15)));
  return ws;
}

export async function xlsxWorkbook(ExcelJS: Excel, r: Report): Promise<ExcelJSNs.Workbook> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'RŽL';
  const used = new Set<string>();
  const sheets = r.splitSections ? r.sections.map((s) => [s]) : [r.sections];
  for (const list of sheets) {
    if (!list.length) continue;
    const ws = newSheet(wb, r, r.splitSections ? list[0].name : 'Pořadí', used, list[0].columns);
    let row = 1;
    for (const line of r.head) writeRuns(ws, row++, line, r.fontSize);
    row++;
    let first: ReturnType<typeof writeSection> | null = null;
    for (const s of list) {
      const w = writeSection(ws, r, s, row);
      first ??= w;
      row = w.next + 1;
    }
    const freeze = list[0].freezeCols ?? 0;
    if (first && list.length === 1) {
      ws.views = [{ state: 'frozen', xSplit: freeze, ySplit: first.headTo }];
      ws.pageSetup.printTitlesRow = `${first.headFrom}:${first.headTo}`;
    } else if (freeze) ws.views = [{ state: 'frozen', xSplit: freeze, ySplit: 0 }];
  }
  return wb;
}

export async function toXlsx(r: Report): Promise<Blob> {
  const mod = await import('exceljs');
  const ExcelJS = ((mod as { default?: Excel }).default ?? mod) as Excel;
  const buf = await (await xlsxWorkbook(ExcelJS, r)).xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// ─────────────────────────── CSV ───────────────────────────

/** One CSV of a section (Excel: semicolon, BOM, decimal comma); group headers are prefixed to the column header. */
export function csvText(s: Section): string {
  const esc = (x: string) => (/[;"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
  const grid = headerGrid(s);
  const head = s.columns.map((_, ci) => {
    const parts: string[] = [];
    for (const hr of grid) {
      // the group covering this column in this header row
      let k = ci;
      while (k > 0 && hr[k] == null) k--;
      const h = hr[k];
      if (h && (k === ci || h.span > ci - k) && h.text) parts.push(h.text);
    }
    return parts.join(' ');
  });
  const lines = [head, ...s.rows.map((row) => row.map((c) => text(cell(c).v)))];
  return '﻿' + lines.map((l) => l.map(esc).join(';')).join('\r\n');
}

// ─────────────────────────── files ───────────────────────────

/** Files of a report: one PDF / XLSX, or one CSV per section. */
export async function renderReport(r: Report, format: Format): Promise<OutFile[]> {
  if (format === 'pdf') return [{ name: `${r.file}.pdf`, data: await toPdf(r) }];
  if (format === 'xlsx') return [{ name: `${r.file}.xlsx`, data: await toXlsx(r) }];
  return r.sections.map((s) => ({
    name: r.sections.length === 1 ? `${r.file}.csv` : `${r.file}_${slug(s.name)}.csv`,
    data: new Blob([csvText(s)], { type: 'text/csv;charset=utf-8' }),
  }));
}

export function saveFile(f: OutFile): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f.data);
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Saves the files: a single one directly, several as one ZIP. */
export async function saveFiles(files: OutFile[], zipName: string): Promise<void> {
  if (files.length === 1) return saveFile(files[0]);
  const { zipSync } = await import('fflate');
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) entries[f.name] = new Uint8Array(await f.data.arrayBuffer());
  saveFile({ name: `${zipName}.zip`, data: new Blob([zipSync(entries, { level: 6 })], { type: 'application/zip' }) });
}
