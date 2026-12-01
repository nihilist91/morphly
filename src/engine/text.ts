// Text / Markdown / Word → HTML, ready to be printed to PDF by the platform layer.
import { marked } from 'marked';
import { ToolError } from './bytes';

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** True when most letters are Arabic/Hebrew script — the PDF is then laid out right-to-left. */
export function isRtlText(s: string) {
  const sample = s.slice(0, 4000);
  const rtl = (sample.match(/[֐-ࣿיִ-ﻼ]/g) ?? []).length;
  const ltr = (sample.match(/[A-Za-zÀ-ɏ]/g) ?? []).length;
  return rtl > ltr;
}

export interface DocStyle {
  title?: string;
  fontSize?: number; // pt
  font?: 'sans' | 'serif' | 'mono';
  dir?: 'auto' | 'ltr' | 'rtl';
  extraCss?: string;
}

const FONTS = {
  sans: `-apple-system, Roboto, "Noto Sans", "Noto Naskh Arabic", "Segoe UI", Arial, sans-serif`,
  serif: `"Noto Serif", Georgia, "Times New Roman", "Noto Naskh Arabic", serif`,
  mono: `"Roboto Mono", "Noto Sans Mono", Menlo, Consolas, monospace`,
};

/** Wraps body HTML in a print-friendly document (A4 margins are set by the printer). */
export function htmlDoc(body: string, s: DocStyle = {}, plainForDir = body) {
  const dir = s.dir === 'rtl' || (s.dir !== 'ltr' && isRtlText(plainForDir)) ? 'rtl' : 'ltr';
  return `<!doctype html><html dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(s.title ?? 'Morphly')}</title>
<style>
@page{margin:18mm 16mm}
html,body{margin:0;padding:0}
body{font-family:${FONTS[s.font ?? 'sans']};font-size:${s.fontSize ?? 11}pt;line-height:1.5;color:#111;word-wrap:break-word}
h1{font-size:1.8em;margin:.2em 0 .6em}h2{font-size:1.4em;margin:1.2em 0 .5em}h3{font-size:1.15em}
pre,code{font-family:${FONTS.mono};font-size:.9em}
pre{background:#f4f5f8;padding:10px 12px;border-radius:6px;white-space:pre-wrap}
blockquote{margin:0;padding:2px 14px;border-inline-start:3px solid #c9cdd6;color:#444}
img{max-width:100%}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #cfd4dc;padding:4px 6px;text-align:start}th{background:#eef0f6}
.plain{white-space:pre-wrap}
${s.extraCss ?? ''}
</style></head><body>${body}</body></html>`;
}

export function textToHtml(text: string, s: DocStyle = {}) {
  return htmlDoc(`<div class="plain">${escapeHtml(text.replace(/\r\n/g, '\n'))}</div>`, s, text);
}

export function markdownToHtmlBody(md: string): string {
  return marked.parse(md, { async: false, gfm: true, breaks: true }) as string;
}
export function markdownToHtml(md: string, s: DocStyle = {}) {
  return htmlDoc(markdownToHtmlBody(md), s, md);
}

/** Very small HTML → text (for "Word → Text" and previews). */
export function htmlToText(html: string) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// mammoth is loaded lazily: it is big and only needed for Word files.
type MammothInput = { arrayBuffer: ArrayBuffer; buffer: ArrayBuffer };
type Mammoth = {
  convertToHtml(input: MammothInput): Promise<{ value: string; messages: unknown[] }>;
  extractRawText(input: MammothInput): Promise<{ value: string }>;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const mammoth = () => require('mammoth') as Mammoth;
// The app (Metro, "browser" build) reads `arrayBuffer`; Node (tests) reads `buffer`.
const input = (b: Uint8Array): MammothInput => {
  const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  return { arrayBuffer: ab, buffer: ab };
};

export async function docxToHtmlBody(bytes: Uint8Array): Promise<string> {
  try {
    const r = await mammoth().convertToHtml(input(bytes));
    return r.value;
  } catch (e) {
    throw new ToolError('badDocx', String((e as Error)?.message ?? e));
  }
}
export async function docxToText(bytes: Uint8Array): Promise<string> {
  try {
    return (await mammoth().extractRawText(input(bytes))).value.replace(/\n{3,}/g, '\n\n').trim();
  } catch (e) {
    throw new ToolError('badDocx', String((e as Error)?.message ?? e));
  }
}

// ---------- text toolbox ----------
// Letters without \p{L} (Unicode property escapes aren't safe on every JS engine).
const L = 'A-Za-z\\u00c0-\\u024f\\u0370-\\u03ff\\u0400-\\u04ff';

export type TextOp = 'upper' | 'lower' | 'title' | 'sentence' | 'trim' | 'dedupe' | 'sort' | 'arabicDigits' | 'latinDigits' | 'noDiacritics' | 'slug';
export function transformText(s: string, op: TextOp): string {
  switch (op) {
    case 'upper':
      return s.toUpperCase();
    case 'lower':
      return s.toLowerCase();
    case 'title':
      return s.toLowerCase().replace(new RegExp(`(^|[\\s\\-'’(])([${L}])`, 'g'), (_, a, b) => a + b.toUpperCase());
    case 'sentence':
      return s.toLowerCase().replace(new RegExp(`(^\\s*|[.!?؟]\\s+)([${L}])`, 'g'), (_, a, b) => a + b.toUpperCase());
    case 'trim':
      return s
        .split('\n')
        .map((l) => l.replace(/[ \t]+/g, ' ').trim())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    case 'dedupe':
      return [...new Set(s.split('\n'))].join('\n');
    case 'sort':
      return s
        .split('\n')
        .sort((a, b) => a.localeCompare(b))
        .join('\n');
    case 'arabicDigits':
      return s.replace(/[0-9]/g, (d) => String.fromCharCode(0x660 + +d));
    case 'latinDigits':
      return s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
    case 'noDiacritics':
      return s.normalize('NFD').replace(/[̀-ًͯ-ٰٟ]/g, '').normalize('NFC');
    case 'slug':
      return s
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9؀-ۿ]+/g, '-')
        .replace(/^-+|-+$/g, '');
  }
}

export function textStats(s: string) {
  const words = s.trim() ? s.trim().split(/\s+/).length : 0;
  return { chars: [...s].length, charsNoSpaces: [...s.replace(/\s/g, '')].length, words, lines: s ? s.split('\n').length : 0, readMin: Math.max(1, Math.round(words / 220)) };
}
