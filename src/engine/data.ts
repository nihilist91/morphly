// Spreadsheet & structured-data conversions (SheetJS, pure JS).
import * as XLSX from 'xlsx';
import { baseOf, decodeText, extOf, toCp1252, ToolError, utf8, type OutFile } from './bytes';
import { escapeHtml } from './text';

const pad = (n: number) => String(n).padStart(2, '0');

export type SheetTarget = 'xlsx' | 'csv' | 'tsv' | 'json' | 'html' | 'unl' | 'ods' | 'md';

export function readBook(name: string, bytes: Uint8Array): XLSX.WorkBook {
  const ext = extOf(name);
  try {
    if (ext === 'json') return jsonToBook(decodeText(bytes));
    if (ext === 'unl') return unlToBook(decodeText(bytes));
    if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
      const text = decodeText(bytes).replace(/^\ufeff/, '');
      const FS = ext === 'tsv' ? '\t' : guessDelimiter(text);
      // raw: keep every cell as text (SheetJS would read 01/12/2026 as January 12th), then type numbers ourselves.
      const wb = XLSX.read(text, { type: 'string', FS, raw: true });
      typeNumbers(wb, FS === ';');
      return wb;
    }
    // No cellDates: date cells stay Excel serials + their format, converted exactly (no timezone drift) by normalizeDates.
    return XLSX.read(bytes, { type: 'array', cellNF: true });
  } catch (e) {
    if (e instanceof ToolError) throw e;
    throw new ToolError('badSheet', String((e as Error)?.message ?? e));
  }
}

/** "1250,50" → 1250.5 when the file uses ';' (French Excel), "1250.50" otherwise. Leading zeros (RIB, codes) stay text. */
function typeNumbers(wb: XLSX.WorkBook, commaDecimal: boolean) {
  const re = commaDecimal ? /^-?\d+(,\d+)?$/ : /^-?\d+(\.\d+)?$/;
  for (const s of wb.SheetNames) {
    const ws = wb.Sheets[s];
    for (const addr of Object.keys(ws)) {
      if (addr[0] === '!') continue;
      const c = ws[addr] as XLSX.CellObject;
      if (c.t !== 's' || typeof c.v !== 'string') continue;
      const v = c.v.trim();
      if (!re.test(v) || (/^-?0\d/.test(v) && !/^-?0[.,]/.test(v)) || v.replace(/\D/g, '').length > 15) continue;
      c.t = 'n';
      c.v = Number(commaDecimal ? v.replace(',', '.') : v);
      delete c.w;
    }
  }
}

/** Turns date-formatted serial cells into text in the chosen format — exact, timezone-proof. */
export function normalizeDates(wb: XLSX.WorkBook, f: SheetConvertOpts['dateFormat'] = 'dmy') {
  for (const s of wb.SheetNames) {
    const ws = wb.Sheets[s];
    for (const addr of Object.keys(ws)) {
      if (addr[0] === '!') continue;
      const c = ws[addr] as XLSX.CellObject;
      const isDateCell = (c.t === 'n' && c.z != null && XLSX.SSF.is_date(String(c.z))) || c.t === 'd';
      if (!isDateCell) continue;
      let y: number, m: number, d: number, H = 0, M = 0;
      if (c.t === 'd') {
        const dt = c.v as Date;
        [y, m, d, H, M] = [dt.getFullYear(), dt.getMonth() + 1, dt.getDate(), dt.getHours(), dt.getMinutes()];
      } else {
        // Round to the minute: files written by some tools store 23:59:40 for midnight.
        const p = XLSX.SSF.parse_date_code(Math.round((c.v as number) * 1440) / 1440);
        if (!p) continue;
        [y, m, d, H, M] = [p.y, p.m, p.d, p.H, p.M];
      }
      const hasTime = /[hs]/i.test(String(c.z ?? '').replace(/"[^"]*"/g, '')) && (H || M);
      const date = f === 'ymd' ? `${y}-${pad(m)}-${pad(d)}` : f === 'mdy' ? `${pad(m)}/${pad(d)}/${y}` : `${pad(d)}/${pad(m)}/${y}`;
      c.t = 's';
      c.v = hasTime ? `${date} ${pad(H)}:${pad(M)}` : date;
      delete c.w;
      delete c.z;
    }
  }
  return wb;
}

export const sheetNames = (wb: XLSX.WorkBook) => wb.SheetNames;

/** Picks , ; or tab by counting them on the first lines (French Excel exports use ';'). */
export function guessDelimiter(text: string) {
  const head = text.split(/\r?\n/).slice(0, 5).join('\n');
  const count = (c: string) => head.split(c).length - 1;
  const cands: [string, number][] = [
    [',', count(',')],
    [';', count(';')],
    ['\t', count('\t')],
    ['|', count('|')],
  ];
  cands.sort((a, b) => b[1] - a[1]);
  return cands[0][1] > 0 ? cands[0][0] : ',';
}

function jsonToBook(text: string): XLSX.WorkBook {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ToolError('badJson');
  }
  const wb = XLSX.utils.book_new();
  const add = (name: string, rows: unknown) => {
    const arr = Array.isArray(rows) ? rows : [rows];
    const flat = arr.map((r) => (r && typeof r === 'object' && !Array.isArray(r) ? flatten(r as Record<string, unknown>) : { value: r }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flat), name.slice(0, 31) || 'Sheet1');
  };
  if (data && typeof data === 'object' && !Array.isArray(data) && Object.values(data).every(Array.isArray)) {
    for (const [k, v] of Object.entries(data)) add(k, v);
  } else add('Sheet1', data);
  return wb;
}

/** {a:{b:1}} → {"a.b":1}; arrays become JSON text. */
function flatten(o: Record<string, unknown>, prefix = '', out: Record<string, unknown> = {}) {
  for (const [k, v] of Object.entries(o)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) flatten(v as Record<string, unknown>, key, out);
    else out[key] = Array.isArray(v) ? JSON.stringify(v) : v;
  }
  return out;
}

function unlToBook(text: string): XLSX.WorkBook {
  const rows = text
    .split(/\r?\n/)
    .filter((l) => l.length)
    .map((line) => {
      const cells: string[] = [];
      let cur = '';
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '\\' && i + 1 < line.length) cur += line[++i];
        else if (ch === '|') {
          cells.push(cur);
          cur = '';
        } else cur += ch;
      }
      if (cur) cells.push(cur);
      return cells;
    });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Sheet1');
  return wb;
}

export interface SheetConvertOpts {
  sheet?: 'first' | 'all' | string;
  /** For csv: ',' ';' or '\t' */
  delimiter?: string;
  /** UNL: drop the first row (column titles) */
  skipHeader?: boolean;
  dateFormat?: 'dmy' | 'ymd' | 'mdy';
  encoding?: 'utf8' | 'cp1252';
  /** UNL decimal separator */
  decimal?: '.' | ',';
}

function pickSheets(wb: XLSX.WorkBook, which: SheetConvertOpts['sheet']) {
  if (!which || which === 'first') return [wb.SheetNames[0]];
  if (which === 'all') return wb.SheetNames;
  return wb.SheetNames.includes(which) ? [which] : [wb.SheetNames[0]];
}

function fmtDate(d: Date, f: SheetConvertOpts['dateFormat'] = 'dmy') {
  // SheetJS gives local-midnight dates for date cells; read local parts.
  const D = pad(d.getDate());
  const M = pad(d.getMonth() + 1);
  const Y = d.getFullYear();
  return f === 'ymd' ? `${Y}-${M}-${D}` : f === 'mdy' ? `${M}/${D}/${Y}` : `${D}/${M}/${Y}`;
}

/** Rows as plain values, trimmed of fully-empty trailing rows/cols. */
export function sheetRows(ws: XLSX.WorkSheet): unknown[][] {
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '', blankrows: false });
  return rows.filter((r) => r.some((c) => c !== '' && c != null));
}

function encode(text: string, enc: SheetConvertOpts['encoding']) {
  return enc === 'cp1252' ? toCp1252(text) : utf8(text);
}

export function convertBook(name: string, wb: XLSX.WorkBook, to: SheetTarget, o: SheetConvertOpts = {}): OutFile[] {
  const base = baseOf(name);
  const sheets = pickSheets(wb, o.sheet);
  const multi = sheets.length > 1;
  const fileFor = (sheet: string, ext: string) => (multi ? `${base}_${sheet}.${ext}` : `${base}.${ext}`);

  if (to !== 'xlsx' && to !== 'ods') normalizeDates(wb, o.dateFormat);
  if (to === 'xlsx' || to === 'ods') {
    const out = XLSX.utils.book_new();
    for (const s of sheets) XLSX.utils.book_append_sheet(out, wb.Sheets[s], s);
    const data = XLSX.write(out, { type: 'array', bookType: to, compression: true }) as ArrayBuffer;
    return [{ name: `${base}.${to}`, bytes: new Uint8Array(data) }];
  }
  if (to === 'json') {
    const obj: Record<string, unknown[]> = {};
    for (const s of sheets) obj[s] = XLSX.utils.sheet_to_json(wb.Sheets[s], { defval: null, raw: true });
    const val = multi ? obj : obj[sheets[0]];
    return [{ name: `${base}.json`, bytes: utf8(JSON.stringify(val, dateReplacer, 2)) }];
  }
  return sheets.map((s) => {
    const ws = wb.Sheets[s];
    if (to === 'csv' || to === 'tsv') {
      const FS = to === 'tsv' ? '\t' : o.delimiter || ',';
      const csv = XLSX.utils.sheet_to_csv(ws, { FS, blankrows: false, rawNumbers: true });
      // BOM so Excel opens UTF-8 accents/Arabic correctly.
      const text = o.encoding === 'cp1252' ? csv : '﻿' + csv;
      return { name: fileFor(s, to), bytes: encode(text, o.encoding) };
    }
    if (to === 'unl') return { name: fileFor(s, 'unl'), bytes: encode(toUnl(sheetRows(ws), o), o.encoding) };
    if (to === 'md') return { name: fileFor(s, 'md'), bytes: utf8(toMarkdown(sheetRows(ws))) };
    return { name: fileFor(s, 'html'), bytes: utf8(sheetHtmlDoc(s, ws)) };
  });
}

const dateReplacer = (_k: string, v: unknown) => v;

/** Informix/TGR-style UNL: fields separated by '|', every line ends with '|', '|' and '\' escaped. */
export function toUnl(rows: unknown[][], o: SheetConvertOpts = {}): string {
  const body = o.skipHeader === false ? rows : rows.slice(1);
  const cell = (v: unknown) => {
    let s: string;
    if (v instanceof Date) s = fmtDate(v, o.dateFormat);
    else if (typeof v === 'number') s = o.decimal === ',' ? String(v).replace('.', ',') : String(v);
    else s = String(v ?? '').trim();
    return s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  };
  return body.map((r) => r.map(cell).join('|') + '|').join('\n') + (body.length ? '\n' : '');
}

function toMarkdown(rows: unknown[][]) {
  if (!rows.length) return '';
  const w = Math.max(...rows.map((r) => r.length));
  const cell = (v: unknown) => (v instanceof Date ? fmtDate(v) : String(v ?? '')).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const line = (r: unknown[]) => '| ' + Array.from({ length: w }, (_, i) => cell(r[i])).join(' | ') + ' |';
  return [line(rows[0]), '|' + ' --- |'.repeat(w), ...rows.slice(1).map(line)].join('\n') + '\n';
}

/** A printable HTML table (used for Sheet → PDF and Sheet → HTML). */
export function sheetTableHtml(ws: XLSX.WorkSheet, header = true): string {
  const rows = sheetRows(ws);
  if (!rows.length) return '<p>—</p>';
  const w = Math.max(...rows.map((r) => r.length));
  const cell = (v: unknown) => (v instanceof Date ? fmtDate(v) : typeof v === 'number' ? v.toLocaleString('fr-FR', { maximumFractionDigits: 6 }) : String(v ?? ''));
  const tr = (r: unknown[], tag: 'td' | 'th') =>
    '<tr>' + Array.from({ length: w }, (_, i) => `<${tag}${typeof r[i] === 'number' ? ' class="n"' : ''}>${escapeHtml(cell(r[i]))}</${tag}>`).join('') + '</tr>';
  const [head, ...body] = header ? rows : [[], ...rows];
  return `<table>${header ? `<thead>${tr(head, 'th')}</thead>` : ''}<tbody>${body.map((r) => tr(r, 'td')).join('')}</tbody></table>`;
}

export const TABLE_CSS = `
table{border-collapse:collapse;width:100%;font-size:10px}
th,td{border:1px solid #cfd4dc;padding:4px 6px;text-align:start;vertical-align:top}
th{background:#eef0f6;font-weight:700}
tr:nth-child(even) td{background:#fafbfd}
td.n,th.n{text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}
h2{font-size:14px;margin:18px 0 8px}
thead{display:table-header-group}
tr{page-break-inside:avoid}`;

export function sheetHtmlDoc(title: string, ws: XLSX.WorkSheet) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font-family:sans-serif;margin:24px}${TABLE_CSS}</style></head><body>${sheetTableHtml(ws)}</body></html>`;
}

/** Body HTML for printing one or several sheets to PDF. */
export function bookPrintBody(wb: XLSX.WorkBook, which: SheetConvertOpts['sheet'] = 'all') {
  normalizeDates(wb);
  const sheets = pickSheets(wb, which);
  return sheets.map((s) => (sheets.length > 1 ? `<h2>${escapeHtml(s)}</h2>` : '') + sheetTableHtml(wb.Sheets[s])).join('<div style="page-break-after:always"></div>');
}

/** Widest sheet decides if landscape printing is better. */
export function prefersLandscape(wb: XLSX.WorkBook) {
  return wb.SheetNames.some((s) => {
    const ref = wb.Sheets[s]['!ref'];
    return ref ? XLSX.utils.decode_range(ref).e.c >= 7 : false;
  });
}

// ---------- JSON helpers ----------
export function formatJson(text: string, mode: 'pretty' | 'minify' | 'sort' = 'pretty') {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch (e) {
    throw new ToolError('badJson', String((e as Error).message));
  }
  if (mode === 'minify') return JSON.stringify(v);
  if (mode === 'sort') return JSON.stringify(sortKeys(v), null, 2);
  return JSON.stringify(v, null, 2);
}
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.keys(v as object)
        .sort()
        .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
    );
  return v;
}
