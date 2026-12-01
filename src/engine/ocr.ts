// What to do with OCR results (lines + boxes from ML Kit): plain text, Word (.docx), Excel (.xlsx).
// The searchable-PDF text layer lives in pdf.ts (addTextLayer).
import { strToU8, zipSync } from 'fflate';
import * as XLSX from 'xlsx';

export interface OcrLine {
  text: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** ML Kit block (paragraph) index */
  block: number;
  /** Word boxes, when the recognizer gives them (used to split table cells). */
  words?: { text: string; left: number; right: number }[];
}
export interface OcrPage {
  width: number;
  height: number;
  lines: OcrLine[];
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const h = (l: OcrLine) => l.bottom - l.top;

interface Para {
  text: string;
  heading: boolean;
}

/** Groups lines into paragraphs (ML Kit blocks, split at bullets), flags big-text blocks as headings. */
export function paragraphs(page: OcrPage): Para[] {
  const med = median(page.lines.map(h)) || 1;
  const blocks = new Map<number, OcrLine[]>();
  for (const l of page.lines) blocks.set(l.block, [...(blocks.get(l.block) ?? []), l]);
  const ordered = [...blocks.values()].sort((a, b) => a[0].top - b[0].top || a[0].left - b[0].left);
  const out: Para[] = [];
  for (const lines of ordered) {
    const heading = median(lines.map(h)) > med * 1.35 && lines.length <= 3;
    let cur: string[] = [];
    const flush = () => {
      if (cur.length) out.push({ text: cur.join(' ').replace(/\s+/g, ' ').trim(), heading });
      cur = [];
    };
    for (const l of lines) {
      if (/^\s*([-•·*▪●]|\d{1,2}[.)]|[a-z][.)])\s/.test(l.text)) flush();
      // "end-of-line hyphen-" joins with the next line without a space
      if (cur.length && /[A-Za-zÀ-ÿ]-$/.test(cur[cur.length - 1])) cur[cur.length - 1] = cur[cur.length - 1].slice(0, -1) + l.text.trim();
      else cur.push(l.text.trim());
    }
    flush();
  }
  return out.filter((p) => p.text);
}

export function ocrToText(pages: OcrPage[]): string {
  return pages
    .map((p, i) => {
      const body = paragraphs(p)
        .map((x) => x.text)
        .join('\n\n');
      return pages.length > 1 ? `── ${i + 1} ──\n\n${body}` : body;
    })
    .join('\n\n')
    .trim();
}

// ---------- Word ----------
const xml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

export function ocrToDocx(pages: OcrPage[], title = 'Document'): Uint8Array {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const para = (p: Para) =>
    p.heading
      ? `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t xml:space="preserve">${xml(p.text)}</w:t></w:r></w:p>`
      : `<w:p><w:r><w:t xml:space="preserve">${xml(p.text)}</w:t></w:r></w:p>`;
  const body = pages.map((pg, i) => (i ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '') + paragraphs(pg).map(para).join('')).join('');
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body>${body || '<w:p/>'}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style></w:styles>`;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  return zipSync({
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
    ),
    'word/_rels/document.xml.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    ),
    'word/document.xml': strToU8(doc),
    'word/styles.xml': strToU8(styles),
    'docProps/core.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(title)}</dc:title><dc:creator>Morphly</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created></cp:coreProperties>`,
    ),
  });
}

// ---------- Excel ----------
/** "1 250,50" / "1,250.50" / "300" → number; codes with leading zeros (RIB, CIN) stay text. */
export function cellValue(raw: string): string | number {
  const s = raw.trim();
  if (!/^-?[\d\s., ]+$/.test(s) || !/\d/.test(s)) return s;
  const digits = s.replace(/\D/g, '');
  if ((/^-?0\d/.test(s.replace(/\s/g, '')) && !/^-?0[.,]/.test(s)) || digits.length > 15) return s;
  let t = s.replace(/[\s ]/g, '');
  const lc = t.lastIndexOf(',');
  const ld = t.lastIndexOf('.');
  if (lc > ld) t = t.replace(/\./g, '').replace(',', '.');
  else if (ld > lc && lc >= 0) t = t.replace(/,/g, '');
  else if (lc < 0 && (t.match(/\./g) ?? []).length > 1) t = t.replace(/\./g, ''); // 1.250.000
  const v = Number(t);
  return Number.isFinite(v) ? v : s;
}

/** Rebuilds a table from line boxes: rows by vertical overlap, columns by clustering left edges. */
/** Splits a line where words are far apart ("Papier A4      1 250,50" → two cells). */
function splitCells(l: OcrLine): OcrLine[] {
  const w = l.words;
  if (!w || w.length < 2) return [l];
  const gap = Math.max(12, (l.bottom - l.top) * 1.6);
  const out: OcrLine[] = [];
  let cur = [w[0]];
  const push = () => out.push({ ...l, text: cur.map((x) => x.text).join(' '), left: cur[0].left, right: cur[cur.length - 1].right, words: cur });
  for (let i = 1; i < w.length; i++) {
    if (w[i].left - w[i - 1].right > gap) {
      push();
      cur = [w[i]];
    } else cur.push(w[i]);
  }
  push();
  return out;
}

export function tableFromPage(page: OcrPage): (string | number)[][] {
  const lines = page.lines.flatMap(splitCells).sort((a, b) => (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2);
  const rows: OcrLine[][] = [];
  for (const l of lines) {
    const row = rows[rows.length - 1];
    const cy = (l.top + l.bottom) / 2;
    if (row && row.some((r) => cy > r.top && cy < r.bottom)) row.push(l);
    else rows.push([l]);
  }
  // Column starts come from rows with several cells (the table); single-line rows (titles, text) go in column A.
  const tol = Math.max(8, page.width * 0.025);
  const lefts = rows
    .filter((r) => r.length > 1)
    .flat()
    .map((l) => l.left)
    .sort((a, b) => a - b);
  const cols: number[] = [];
  for (const x of lefts) if (!cols.length || x - cols[cols.length - 1] > tol) cols.push(x);
  if (!cols.length) cols.push(0);
  return rows.map((row) => {
    const cells: string[] = Array(cols.length).fill('');
    for (const l of row.sort((a, b) => a.left - b.left)) {
      let ci = 0;
      if (row.length > 1) for (let k = 0; k < cols.length; k++) if (l.left >= cols[k] - tol / 2) ci = k;
      cells[ci] = cells[ci] ? `${cells[ci]} ${l.text}` : l.text;
    }
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    return cells.map(cellValue);
  });
}

export function ocrToXlsx(pages: OcrPage[], oneSheet = false): Uint8Array {
  const wb = XLSX.utils.book_new();
  if (oneSheet) {
    const rows = pages.flatMap((p, i) => (i ? [[], ...tableFromPage(p)] : tableFromPage(p)));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Sheet1');
  } else pages.forEach((p, i) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(tableFromPage(p)), `Page ${i + 1}`));
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer);
}
