// Pure helpers shared by every engine module (no React Native imports — tested in Node).
import { strFromU8, strToU8 } from 'fflate';

export type Kind = 'pdf' | 'image' | 'sheet' | 'doc' | 'text' | 'archive' | 'other';

/** A named blob produced by an engine function. The platform layer writes it to disk. */
export interface OutFile {
  name: string;
  bytes: Uint8Array;
}

export class ToolError extends Error {
  constructor(
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

// ---------- names ----------
export const extOf = (name: string) => {
  const m = /\.([a-z0-9]{1,8})$/i.exec(name.trim());
  return m ? m[1].toLowerCase() : '';
};
export const baseOf = (name: string) => name.trim().replace(/\.[a-z0-9]{1,8}$/i, '') || 'file';
export const withExt = (name: string, ext: string) => `${baseOf(name)}.${ext}`;
export const withSuffix = (name: string, suffix: string, ext?: string) => `${baseOf(name)}_${suffix}.${ext ?? (extOf(name) || 'bin')}`;
/** Strip characters that Android's SAF or other apps choke on. */
export const safeName = (name: string) =>
  name
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'file';

/** Make names unique inside one batch: a.pdf, a (2).pdf, a (3).pdf … */
export function uniqueNames<T extends { name: string }>(files: T[]): T[] {
  const seen = new Map<string, number>();
  return files.map((f) => {
    const key = f.name.toLowerCase();
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    if (n === 1) return f;
    const ext = extOf(f.name);
    return { ...f, name: `${baseOf(f.name)} (${n})${ext ? '.' + ext : ''}` };
  });
}

const EXT_KIND: Record<string, Kind> = {
  pdf: 'pdf',
  jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', heic: 'image', heif: 'image', gif: 'image', bmp: 'image',
  xlsx: 'sheet', xls: 'sheet', xlsm: 'sheet', ods: 'sheet', csv: 'sheet', tsv: 'sheet', unl: 'sheet', numbers: 'sheet',
  docx: 'doc', odt: 'doc', rtf: 'doc',
  txt: 'text', md: 'text', markdown: 'text', html: 'text', htm: 'text', json: 'text', xml: 'text', log: 'text', b64: 'text',
  zip: 'archive',
};
export const kindOf = (name: string): Kind => EXT_KIND[extOf(name)] ?? 'other';

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', bmp: 'image/bmp', svg: 'image/svg+xml',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  csv: 'text/csv', tsv: 'text/tab-separated-values', unl: 'text/plain',
  txt: 'text/plain', md: 'text/markdown', html: 'text/html', htm: 'text/html', json: 'application/json', xml: 'application/xml',
  zip: 'application/zip', vcf: 'text/vcard',
};
export const mimeOf = (name: string) => MIME[extOf(name)] ?? 'application/octet-stream';

/** Guess a file type from its first bytes — for files that arrive without (or with a wrong) extension. */
export function sniff(b: Uint8Array): string | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  if (b.length < 4) return null;
  if (at(0, 0x25, 0x50, 0x44, 0x46)) return 'pdf';
  if (at(0, 0xff, 0xd8, 0xff)) return 'jpg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'png';
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'gif';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'webp';
  if (at(4, 0x66, 0x74, 0x79, 0x70) && /^(heic|heix|mif1|msf1|hevc)/.test(String.fromCharCode(...b.subarray(8, 12)))) return 'heic';
  if (at(0, 0x42, 0x4d)) return 'bmp';
  if (at(0, 0xd0, 0xcf, 0x11, 0xe0)) return 'xls';
  if (at(0, 0x50, 0x4b, 0x03, 0x04)) {
    // OOXML/ODF are zips — peek at the first entry names.
    const head = latin1(b.subarray(0, Math.min(b.length, 4000)));
    if (head.includes('word/')) return 'docx';
    if (head.includes('xl/')) return 'xlsx';
    if (head.includes('opendocument.spreadsheet')) return 'ods';
    if (head.includes('opendocument.text')) return 'odt';
    return 'zip';
  }
  return null;
}

// ---------- encodings ----------
export const utf8 = (s: string) => strToU8(s);
export const fromUtf8 = (b: Uint8Array) => strFromU8(b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? b.subarray(3) : b);
export function latin1(b: Uint8Array) {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return s;
}
/** Encode to Windows-1252 (Latin-1 superset). Unmappable characters become '?'. */
export function toCp1252(s: string): Uint8Array {
  const extra: Record<number, number> = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    out[i] = c < 0x80 || (c >= 0xa0 && c <= 0xff) ? c : extra[c] ?? 0x3f;
  }
  return out;
}

/** Decode text that is probably UTF-8 but might be Windows-1252 (old Excel CSV exports). */
export function decodeText(b: Uint8Array): string {
  const s = fromUtf8(b);
  return s.includes('�') ? latin1(b) : s;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toBase64(b: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < b.length; i += 3) {
    const n = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rest = b.length - i;
  if (rest === 1) {
    const n = b[i] << 16;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + '==';
  } else if (rest === 2) {
    const n = (b[i] << 16) | (b[i + 1] << 8);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + '=';
  }
  return out;
}
export function fromBase64(s: string): Uint8Array {
  const clean = s.replace(/^data:[^,]*,/, '').replace(/[^A-Za-z0-9+/_-]/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const len = Math.floor((clean.length * 3) / 4);
  const out = new Uint8Array(len);
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2] ?? 'A') & 63) << 6) | (B64.indexOf(clean[i + 3] ?? 'A') & 63);
    if (o < len) out[o++] = (n >> 16) & 255;
    if (o < len && i + 2 < clean.length) out[o++] = (n >> 8) & 255;
    if (o < len && i + 3 < clean.length) out[o++] = n & 255;
  }
  return out.subarray(0, o);
}

// ---------- display ----------
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${n} B`;
  const u = ['KB', 'MB', 'GB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, '')} ${u[i]}`;
}

/** Percentage saved going from `before` to `after` bytes (negative when the file grew). */
export const savedPct = (before: number, after: number) => (before > 0 ? Math.round((1 - after / before) * 100) : 0);

/** Lets the UI thread paint a progress update between heavy synchronous steps. */
export const yieldToUI = () => new Promise<void>((r) => setTimeout(r, 0));
