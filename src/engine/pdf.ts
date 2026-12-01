// All PDF operations run on-device with @cantoo/pdf-lib (pdf-lib fork with encryption support).
import { degrees, LineCapStyle, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from '@cantoo/pdf-lib';
import { baseOf, ToolError, yieldToUI, type OutFile } from './bytes';
import type { OcrPage } from './ocr';
import { flatRanges, groupLabel, parseRanges } from './ranges';

export const PAGE_SIZES = {
  a4: [595.28, 841.89] as [number, number],
  letter: [612, 792] as [number, number],
  a5: [419.53, 595.28] as [number, number],
};
export type PageSizeKey = keyof typeof PAGE_SIZES | 'fit';

// ---------- loading ----------
export async function loadPdf(bytes: Uint8Array, password?: string): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, password ? { password, updateMetadata: false } : { updateMetadata: false });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (/encrypt/i.test(msg)) throw new ToolError(password ? 'wrongPassword' : 'needsPassword');
    if (/password/i.test(msg)) throw new ToolError('wrongPassword');
    throw new ToolError('badPdf', msg);
  }
}

export async function isEncrypted(bytes: Uint8Array): Promise<boolean> {
  try {
    await PDFDocument.load(bytes, { updateMetadata: false });
    return false;
  } catch (e) {
    return /encrypt/i.test(String((e as Error)?.message));
  }
}

const save = (doc: PDFDocument) => doc.save({ useObjectStreams: true });

/** Copies every page into a fresh document: drops orphaned objects, old revisions and any encryption. */
async function rebuild(src: PDFDocument, indexes?: number[]): Promise<PDFDocument> {
  const out = await PDFDocument.create({ updateMetadata: false });
  const idx = indexes ?? src.getPageIndices();
  const pages = await out.copyPages(src, idx);
  pages.forEach((p) => out.addPage(p));
  copyMeta(src, out);
  return out;
}

function copyMeta(src: PDFDocument, out: PDFDocument) {
  const t = src.getTitle();
  const a = src.getAuthor();
  if (t) out.setTitle(t);
  if (a) out.setAuthor(a);
  out.setProducer('Morphly');
  out.setCreator('Morphly');
}

// ---------- info ----------
export interface PdfInfo {
  pages: number;
  sizes: { w: number; h: number; rotation: number }[];
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  producer?: string;
}
export async function pdfInfo(bytes: Uint8Array, password?: string): Promise<PdfInfo> {
  const doc = await loadPdf(bytes, password);
  return {
    pages: doc.getPageCount(),
    sizes: doc.getPages().map((p) => {
      const v = visualSize(p);
      return { w: v.w, h: v.h, rotation: norm(p.getRotation().angle) };
    }),
    title: doc.getTitle() ?? undefined,
    author: doc.getAuthor() ?? undefined,
    subject: doc.getSubject() ?? undefined,
    keywords: doc.getKeywords() ?? undefined,
    producer: doc.getProducer() ?? undefined,
  };
}

// ---------- page geometry: everything is placed in the page's *visual* frame (as the reader sees it) ----------
const norm = (a: number) => ((Math.round(a / 90) * 90) % 360 + 360) % 360;
function visualSize(p: PDFPage) {
  const b = p.getCropBox();
  const r = norm(p.getRotation().angle);
  return r === 90 || r === 270 ? { w: b.height, h: b.width } : { w: b.width, h: b.height };
}
/** Maps a point given in visual coordinates (origin bottom-left as displayed) into PDF user space. */
function place(p: PDFPage, vx: number, vy: number) {
  const b = p.getCropBox();
  const r = norm(p.getRotation().angle);
  switch (r) {
    case 90:
      return { x: b.x + b.width - vy, y: b.y + vx, rotate: 90 };
    case 180:
      return { x: b.x + b.width - vx, y: b.y + b.height - vy, rotate: 180 };
    case 270:
      return { x: b.x + vy, y: b.y + b.height - vx, rotate: 270 };
    default:
      return { x: b.x + vx, y: b.y + vy, rotate: 0 };
  }
}

/** Standard fonts only speak Windows-1252: keep Latin text, swap the rest for '?'. */
function ansi(font: PDFFont, s: string) {
  const supported = new Set(font.getCharacterSet());
  return [...s].map((ch) => (supported.has(ch.codePointAt(0)!) ? ch : '?')).join('');
}

const hex = (h: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

// ---------- organize ----------
export async function mergePdfs(files: { name: string; bytes: Uint8Array; password?: string }[], onProgress?: (p: number) => void): Promise<Uint8Array> {
  if (files.length < 2) throw new ToolError('needTwo');
  const out = await PDFDocument.create({ updateMetadata: false });
  for (let i = 0; i < files.length; i++) {
    const src = await loadPdf(files[i].bytes, files[i].password);
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
    onProgress?.((i + 1) / files.length);
    await yieldToUI();
  }
  out.setProducer('Morphly');
  out.setTitle(baseOf(files[0].name));
  return save(out);
}

export type SplitMode = 'ranges' | 'every' | 'each';
export async function splitPdf(name: string, bytes: Uint8Array, mode: SplitMode, value: string, password?: string): Promise<OutFile[]> {
  const src = await loadPdf(bytes, password);
  const total = src.getPageCount();
  let groups: number[][];
  if (mode === 'each') groups = src.getPageIndices().map((i) => [i]);
  else if (mode === 'every') {
    const n = Math.max(1, Math.floor(+value || 1));
    groups = [];
    for (let i = 0; i < total; i += n) groups.push(src.getPageIndices().slice(i, i + n));
  } else groups = parseRanges(value, total);
  const outs: OutFile[] = [];
  for (const g of groups) {
    const doc = await rebuild(src, g);
    outs.push({ name: `${baseOf(name)}_p${groupLabel(g)}.pdf`, bytes: await save(doc) });
    await yieldToUI();
  }
  return outs;
}

export async function extractPages(bytes: Uint8Array, ranges: string, password?: string) {
  const src = await loadPdf(bytes, password);
  return save(await rebuild(src, flatRanges(ranges, src.getPageCount())));
}

export async function removePages(bytes: Uint8Array, ranges: string, password?: string) {
  const src = await loadPdf(bytes, password);
  const drop = new Set(flatRanges(ranges, src.getPageCount()));
  const keep = src.getPageIndices().filter((i) => !drop.has(i));
  if (!keep.length) throw new ToolError('wouldBeEmpty');
  return save(await rebuild(src, keep));
}

export async function rotatePdf(bytes: Uint8Array, angle: number, ranges = 'all', password?: string) {
  const doc = await loadPdf(bytes, password);
  const pick = new Set(flatRanges(ranges || 'all', doc.getPageCount()));
  doc.getPages().forEach((p, i) => {
    if (pick.has(i)) p.setRotation(degrees(norm(p.getRotation().angle + angle)));
  });
  return save(await rebuild(doc));
}

/** Page organizer output: any order, duplicates allowed, per-page extra rotation. */
export async function reorderPdf(bytes: Uint8Array, plan: { src: number; rotate?: number }[], password?: string) {
  if (!plan.length) throw new ToolError('wouldBeEmpty');
  const src = await loadPdf(bytes, password);
  const out = await PDFDocument.create({ updateMetadata: false });
  const pages = await out.copyPages(
    src,
    plan.map((p) => p.src),
  );
  pages.forEach((p, i) => {
    const extra = plan[i].rotate ?? 0;
    if (extra) p.setRotation(degrees(norm(p.getRotation().angle + extra)));
    out.addPage(p);
  });
  copyMeta(src, out);
  return save(out);
}

export async function reversePdf(bytes: Uint8Array, password?: string) {
  const src = await loadPdf(bytes, password);
  return save(await rebuild(src, src.getPageIndices().reverse()));
}

/** Fix one-sided duplex scans: fronts (1,3,5…) + backs scanned in reverse → 1,2,3,4… */
export async function interleavePdfs(fronts: Uint8Array, backs: Uint8Array, reverseBacks = true) {
  const a = await loadPdf(fronts);
  const b = await loadPdf(backs);
  const out = await PDFDocument.create({ updateMetadata: false });
  const pa = await out.copyPages(a, a.getPageIndices());
  const bi = b.getPageIndices();
  const pb = await out.copyPages(b, reverseBacks ? bi.reverse() : bi);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (pa[i]) out.addPage(pa[i]);
    if (pb[i]) out.addPage(pb[i]);
  }
  out.setProducer('Morphly');
  return save(out);
}

/** Several pages per sheet (handy before printing). */
export async function nUpPdf(bytes: Uint8Array, perSheet: 2 | 4, sheet: 'a4' | 'letter' = 'a4', password?: string) {
  const src = await loadPdf(bytes, password);
  const out = await PDFDocument.create({ updateMetadata: false });
  const embedded = await out.embedPages(src.getPages());
  const [pw, ph] = PAGE_SIZES[sheet];
  const [W, H] = perSheet === 2 ? [ph, pw] : [pw, ph];
  const cols = 2;
  const rows = perSheet === 2 ? 1 : 2;
  const gap = 12;
  const cellW = (W - gap * (cols + 1)) / cols;
  const cellH = (H - gap * (rows + 1)) / rows;
  const rots = src.getPages().map((p) => norm(p.getRotation().angle));
  for (let i = 0; i < embedded.length; i += perSheet) {
    const page = out.addPage([W, H]);
    for (let k = 0; k < perSheet && i + k < embedded.length; k++) {
      const e = embedded[i + k];
      const r = rots[i + k];
      const side = r === 90 || r === 270;
      // Visual (as-displayed) size of the source page
      const vw = side ? e.height : e.width;
      const vh = side ? e.width : e.height;
      const s = Math.min(cellW / vw, cellH / vh);
      const col = k % cols;
      const row = Math.floor(k / cols);
      const X = gap + col * (cellW + gap) + (cellW - vw * s) / 2;
      const Y = H - gap - (row + 1) * cellH - row * gap + (cellH - vh * s) / 2;
      // drawPage rotates counter-clockwise around (x, y): shift the anchor so the rotated page lands in its cell.
      const [x, y] = r === 90 ? [X, Y + e.width * s] : r === 180 ? [X + e.width * s, Y + e.height * s] : r === 270 ? [X + e.height * s, Y] : [X, Y];
      page.drawPage(e, { x, y, xScale: s, yScale: s, rotate: degrees(-r) });
    }
  }
  out.setProducer('Morphly');
  return save(out);
}

// ---------- create ----------
export interface PdfImage {
  bytes: Uint8Array;
  type: 'jpg' | 'png';
}
export async function imagesToPdf(
  images: PdfImage[],
  opts: { pageSize?: PageSizeKey; orientation?: 'auto' | 'portrait' | 'landscape'; margin?: number } = {},
  onProgress?: (p: number) => void,
): Promise<Uint8Array> {
  if (!images.length) throw new ToolError('noInput');
  const { pageSize = 'a4', orientation = 'auto', margin = 0 } = opts;
  const doc = await PDFDocument.create({ updateMetadata: false });
  for (let i = 0; i < images.length; i++) {
    const im = images[i];
    const img = im.type === 'png' ? await doc.embedPng(im.bytes) : await doc.embedJpg(im.bytes);
    const landscapeImg = img.width > img.height;
    let W: number;
    let H: number;
    if (pageSize === 'fit') {
      const k = 841.89 / Math.max(img.width, img.height);
      W = img.width * k + margin * 2;
      H = img.height * k + margin * 2;
    } else {
      const [a, b] = PAGE_SIZES[pageSize];
      const land = orientation === 'landscape' || (orientation === 'auto' && landscapeImg);
      [W, H] = land ? [b, a] : [a, b];
    }
    const page = doc.addPage([W, H]);
    const s = Math.min((W - margin * 2) / img.width, (H - margin * 2) / img.height);
    const w = img.width * s;
    const h = img.height * s;
    page.drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
    onProgress?.((i + 1) / images.length);
    await yieldToUI();
  }
  doc.setProducer('Morphly');
  doc.setCreator('Morphly');
  return save(doc);
}

/** Rebuilds a PDF from rendered page images at the original page sizes (strong "scan" compression). */
export async function pdfFromRenderedPages(pages: { jpg: Uint8Array; w: number; h: number }[]) {
  const doc = await PDFDocument.create({ updateMetadata: false });
  for (const p of pages) {
    const img = await doc.embedJpg(p.jpg);
    doc.addPage([p.w, p.h]).drawImage(img, { x: 0, y: 0, width: p.w, height: p.h });
    await yieldToUI();
  }
  doc.setProducer('Morphly');
  return save(doc);
}

// ---------- edit ----------
export interface WatermarkOpts {
  text: string;
  size?: number; // 0 = auto-fit the diagonal
  opacity?: number; // 0..1
  color?: string;
  angle?: number;
  layout?: 'center' | 'tile';
  pages?: string;
}
export async function watermarkPdf(bytes: Uint8Array, o: WatermarkOpts, password?: string) {
  const doc = await loadPdf(bytes, password);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const text = ansi(font, o.text.trim() || 'CONFIDENTIAL');
  const color = hex(o.color ?? '#d33a3a');
  const opacity = o.opacity ?? 0.2;
  const pick = new Set(flatRanges(o.pages || 'all', doc.getPageCount()));
  doc.getPages().forEach((p, i) => {
    if (!pick.has(i)) return;
    const { w: W, h: H } = visualSize(p);
    const angle = o.angle ?? (o.layout === 'tile' ? 30 : Math.round((Math.atan2(H, W) * 180) / Math.PI));
    const rad = (angle * Math.PI) / 180;
    const unit = font.widthOfTextAtSize(text, 1);
    let size = o.size || Math.min(160, (Math.hypot(W, H) * 0.7) / unit);
    if (o.layout === 'tile') size = o.size || Math.max(18, Math.min(W, H) / 14);
    const tw = unit * size;
    const ch = font.heightAtSize(size, { descender: false }) * 0.8;
    const drawAt = (cx: number, cy: number) => {
      const ox = (tw / 2) * Math.cos(rad) - (ch / 2) * Math.sin(rad);
      const oy = (tw / 2) * Math.sin(rad) + (ch / 2) * Math.cos(rad);
      const pt = place(p, cx - ox, cy - oy);
      p.drawText(text, { x: pt.x, y: pt.y, size, font, color, opacity, rotate: degrees(angle + pt.rotate) });
    };
    if (o.layout === 'tile') {
      const stepX = tw * 0.9 + size * 3;
      const stepY = size * 5;
      for (let y = -stepY; y < H + stepY; y += stepY)
        for (let x = -stepX + ((y / stepY) % 2 ? stepX / 2 : 0); x < W + stepX; x += stepX) drawAt(x, y);
    } else drawAt(W / 2, H / 2);
  });
  return save(doc);
}

export type NumberPos = 'bc' | 'br' | 'bl' | 'tc' | 'tr' | 'tl';
export async function pageNumbersPdf(
  bytes: Uint8Array,
  o: { position?: NumberPos; format?: string; start?: number; size?: number; skipFirst?: boolean },
  password?: string,
) {
  const doc = await loadPdf(bytes, password);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pos = o.position ?? 'bc';
  const size = o.size ?? 11;
  const fmt = o.format ?? '{n}';
  const pages = doc.getPages();
  const first = o.skipFirst ? 1 : 0;
  const total = pages.length - first + (o.start ?? 1) - 1;
  pages.forEach((p, i) => {
    if (i < first) return;
    const n = i - first + (o.start ?? 1);
    const label = ansi(font, fmt.split('{n}').join(String(n)).split('{total}').join(String(total)));
    const { w: W, h: H } = visualSize(p);
    const tw = font.widthOfTextAtSize(label, size);
    const m = 28;
    const vx = pos.endsWith('c') ? (W - tw) / 2 : pos.endsWith('r') ? W - m - tw : m;
    const vy = pos.startsWith('b') ? m - size / 2 : H - m - size / 2;
    const pt = place(p, vx, vy);
    p.drawText(label, { x: pt.x, y: pt.y, size, font, color: rgb(0.2, 0.2, 0.2), rotate: degrees(pt.rotate) });
  });
  return save(doc);
}

export interface Signature {
  /** SVG path data ("M x y L x y …") in pad coordinates (y grows downwards). */
  paths: string[];
  padW: number;
  padH: number;
}
/** Draws a hand-drawn signature as vector strokes. box is relative to the visual page (0..1, from top-left). */
export async function signPdf(
  bytes: Uint8Array,
  sig: Signature,
  o: { pages: number[] | 'all' | 'last'; box: { x: number; y: number; w: number }; color?: string; thickness?: number },
  password?: string,
) {
  const doc = await loadPdf(bytes, password);
  const all = doc.getPages();
  const targets = o.pages === 'all' ? all.map((_, i) => i) : o.pages === 'last' ? [all.length - 1] : o.pages.filter((i) => i >= 0 && i < all.length);
  for (const i of targets) {
    const p = all[i];
    const { w: W, h: H } = visualSize(p);
    const scale = (o.box.w * W) / sig.padW;
    const pt = place(p, o.box.x * W, H - o.box.y * H);
    for (const d of sig.paths) {
      p.drawSvgPath(d, {
        x: pt.x,
        y: pt.y,
        scale,
        rotate: degrees(pt.rotate),
        borderColor: hex(o.color ?? '#1a2a6c'),
        borderWidth: (o.thickness ?? 2.2) / scale,
        borderLineCap: LineCapStyle.Round,
      });
    }
  }
  return save(doc);
}

export async function setMetadata(bytes: Uint8Array, m: { title?: string; author?: string; subject?: string; keywords?: string; clear?: boolean }, password?: string) {
  const doc = await loadPdf(bytes, password);
  if (m.clear) {
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);
    doc.setCreator('');
    doc.setProducer('');
  }
  if (m.title?.trim()) doc.setTitle(m.title.trim());
  if (m.author?.trim()) doc.setAuthor(m.author.trim());
  if (m.subject?.trim()) doc.setSubject(m.subject.trim());
  if (m.keywords?.trim()) doc.setKeywords(m.keywords.split(',').map((k) => k.trim()).filter(Boolean));
  return save(doc);
}

export async function flattenPdf(bytes: Uint8Array, password?: string) {
  const doc = await loadPdf(bytes, password);
  try {
    doc.getForm().flatten();
  } catch {
    throw new ToolError('noForm');
  }
  return save(doc);
}

// ---------- security ----------
export async function protectPdf(bytes: Uint8Array, o: { password: string; ownerPassword?: string; allowPrint?: boolean; allowCopy?: boolean; allowEdit?: boolean }) {
  if (!o.password || o.password.length < 1) throw new ToolError('needPassword');
  const src = await loadPdf(bytes);
  const doc = await rebuild(src);
  doc.encrypt({
    userPassword: o.password,
    ownerPassword: o.ownerPassword || o.password + '#owner',
    permissions: {
      printing: o.allowPrint === false ? false : 'highResolution',
      copying: !!o.allowCopy,
      modifying: !!o.allowEdit,
      annotating: !!o.allowEdit,
      fillingForms: true,
      contentAccessibility: true,
      documentAssembly: !!o.allowEdit,
    },
  });
  return doc.save({ useObjectStreams: false });
}

/** Removes the password (you must know it). */
export async function unlockPdf(bytes: Uint8Array, password: string) {
  const src = await loadPdf(bytes, password);
  return save(await rebuild(src));
}

/** Lossless clean-up: rebuilds the file, drops unused objects and packs objects into streams. */
export async function optimizePdf(bytes: Uint8Array, password?: string) {
  const src = await loadPdf(bytes, password);
  return save(await rebuild(src));
}

// ---------- OCR text layer ----------
/**
 * Puts recognised text invisibly on top of each page (same place as the words in the picture), so the PDF
 * becomes searchable and its text can be selected/copied — the page itself is untouched.
 * `ocr[i]` describes a picture of page i as displayed (rendered page or scan), in that picture's pixels.
 */
export async function addTextLayer(bytes: Uint8Array, ocr: (OcrPage | null)[], password?: string) {
  const doc = await loadPdf(bytes, password);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.getPages().forEach((p, i) => {
    const o = ocr[i];
    if (!o || !o.lines.length || !o.width || !o.height) return;
    const { w: W, h: H } = visualSize(p);
    const sx = W / o.width;
    const sy = H / o.height;
    for (const l of o.lines) {
      const text = ansi(font, l.text.replace(/\s+/g, ' ').trim());
      if (!text) continue;
      const bw = (l.right - l.left) * sx;
      const bh = (l.bottom - l.top) * sy;
      const unit = font.widthOfTextAtSize(text, 1);
      const size = Math.max(1, unit > 0 ? Math.min(bw / unit, bh * 1.6) : bh * 0.8);
      const pt = place(p, l.left * sx, H - l.bottom * sy + bh * 0.18);
      p.drawText(text, { x: pt.x, y: pt.y, size, font, opacity: 0, rotate: degrees(pt.rotate) });
    }
  });
  return save(doc);
}
