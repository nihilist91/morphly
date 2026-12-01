// Executes a catalog tool on real files. Pure engine work + native helpers from src/platform.
import { baseOf, decodeText, extOf, fromBase64, kindOf, mimeOf, sniff, toBase64, ToolError, utf8, withExt, withSuffix, yieldToUI } from '@/engine/bytes';
import { unzipFile, zipFiles } from '@/engine/archive';
import { jpegOrientation } from '@/engine/png';
import { ocrToDocx, ocrToText, ocrToXlsx, type OcrPage } from '@/engine/ocr';
import { renamePlan, type RenameOpts } from '@/engine/rename';
import { ocrPdf, ocrPhoto } from '@/platform/ocr';
import { bookPrintBody, convertBook, formatJson, prefersLandscape, readBook, TABLE_CSS, type SheetTarget } from '@/engine/data';
import * as pdf from '@/engine/pdf';
import { flatRanges } from '@/engine/ranges';
import { docxToHtmlBody, docxToText, escapeHtml, htmlDoc, markdownToHtml, textToHtml } from '@/engine/text';
import { adopt, digest, newJobDir, newScratchDir, readBytes, readText, writeFile } from '@/platform/files';
import { htmlToPdf, imageSizeOf, processImage, renderPdfPage, type ImgFormat, type ImgOps } from '@/platform/media';
import type { FileRef } from '@/lib/types';
import type { OptValues } from './catalog';
import type { Directory } from 'expo-file-system';

export interface RunCtx {
  inputs: FileRef[];
  opts: OptValues;
  /** Password for encrypted PDF inputs (asked when a run fails with needsPassword). */
  password?: string;
  progress: (p: number, label?: string) => void;
}

export interface RunResult {
  outputs: FileRef[];
  before?: number;
  after?: number;
  /** Text shown in the result card (hashes, notes) */
  text?: string;
  /** Hashes per file, so the UI can verify a pasted checksum */
  hashes?: { name: string; md5: string; sha1: string; sha256: string; sha512: string }[];
  notice?: 'rasterized' | 'alreadySmall' | 'noChange' | 'noText';
}

type Runner = (ctx: RunCtx, dir: Directory) => Promise<RunResult>;

const S = (v: unknown, d = '') => (v == null ? d : String(v));
const N = (v: unknown, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
const total = (fs: FileRef[]) => fs.reduce((s, f) => s + (f.size || 0), 0);

/** Applies a per-file PDF transform to every input. */
const eachPdf =
  (fn: (bytes: Uint8Array, ctx: RunCtx) => Promise<Uint8Array>, suffix: string): Runner =>
  async (ctx, dir) => {
    const outputs: FileRef[] = [];
    for (let i = 0; i < ctx.inputs.length; i++) {
      const f = ctx.inputs[i];
      ctx.progress(i / ctx.inputs.length, f.name);
      const out = await fn(await readBytes(f.uri), ctx);
      outputs.push(await writeFile(dir, withSuffix(f.name, suffix, 'pdf'), out));
      await yieldToUI();
    }
    return { outputs, before: total(ctx.inputs), after: total(outputs) };
  };

/** Applies a native image transform to every input. */
const eachImage =
  (plan: (f: FileRef, o: OptValues) => { ops: ImgOps; format: ImgFormat; quality: number; suffix: string }): Runner =>
  async (ctx, dir) => {
    const outputs: FileRef[] = [];
    for (let i = 0; i < ctx.inputs.length; i++) {
      const f = ctx.inputs[i];
      ctx.progress(i / ctx.inputs.length, f.name);
      const p = plan(f, ctx.opts);
      const r = await processImage(f.uri, p.ops, p.format, p.quality);
      outputs.push(await adopt(dir, r.uri, withSuffix(f.name, p.suffix, p.format)));
    }
    return { outputs, before: total(ctx.inputs), after: total(outputs) };
  };

const imgFormatOf = (name: string): ImgFormat => {
  const e = extOf(name);
  return e === 'png' ? 'png' : e === 'webp' ? 'webp' : 'jpg';
};

/** Prepares images for pdf-lib, which embeds only JPEG/PNG: everything else (HEIC, WEBP…) is re-encoded. */
async function pdfImage(f: FileRef, shrink: boolean, maxSide = 2400, quality = 0.82): Promise<pdf.PdfImage> {
  const e = extOf(f.name);
  if (!shrink && (e === 'jpg' || e === 'jpeg' || e === 'png')) {
    const bytes = await readBytes(f.uri);
    const real = sniff(bytes);
    // Photos tagged "rotate on display" (EXIF orientation) are re-encoded upright below.
    if (real === 'png' || (real === 'jpg' && jpegOrientation(bytes) === 1)) return { bytes, type: real };
  }
  const r = await processImage(f.uri, { maxSide: shrink ? maxSide : 0 }, 'jpg', shrink ? quality : 0.92);
  return { bytes: await readBytes(r.uri), type: 'jpg' };
}

/** Renders a (possibly encrypted) PDF's pages to JPEGs. Encrypted inputs are unlocked to scratch first. */
async function renderable(f: FileRef, password?: string): Promise<{ uri: string; info: pdf.PdfInfo }> {
  const bytes = await readBytes(f.uri);
  if (await pdf.isEncrypted(bytes)) {
    if (!password) throw new ToolError('needsPassword');
    const open = await pdf.unlockPdf(bytes, password);
    const tmp = await writeFile(newScratchDir(), 'unlocked.pdf', open);
    return { uri: tmp.uri, info: await pdf.pdfInfo(open) };
  }
  return { uri: f.uri, info: await pdf.pdfInfo(bytes) };
}

type OcrDoc = { name: string; pages: OcrPage[]; /** readable PDF bytes (decrypted) */ pdf?: Uint8Array; uprightUris?: string[] };

/** OCR every input: each PDF page by page; all photos together as one document (in the order given). */
async function ocrInputs(ctx: RunCtx): Promise<OcrDoc[]> {
  const docs: OcrDoc[] = [];
  const photos = ctx.inputs.filter((f) => kindOf(f.name) === 'image');
  const pdfs = ctx.inputs.filter((f) => kindOf(f.name) === 'pdf');
  const total = pdfs.length + (photos.length ? 1 : 0);
  let done = 0;
  for (const f of pdfs) {
    const { uri, info } = await renderable(f, ctx.password);
    const pages = await ocrPdf(uri, info.pages, (i) => ctx.progress((done + i / info.pages) / total, `${f.name} · ${i + 1}/${info.pages}`));
    docs.push({ name: f.name, pages, pdf: await readBytes(uri) });
    done++;
  }
  if (photos.length) {
    const pages: OcrPage[] = [];
    const uprightUris: string[] = [];
    for (let i = 0; i < photos.length; i++) {
      ctx.progress((done + i / photos.length) / total, photos[i].name);
      const r = await ocrPhoto(photos[i].uri);
      pages.push(r.page);
      uprightUris.push(r.uprightUri);
    }
    docs.push({ name: photos.length === 1 ? photos[0].name : `scan_${new Date().toISOString().slice(0, 10)}.jpg`, pages, uprightUris });
  }
  return docs;
}
const noText = (docs: OcrDoc[]) => docs.every((d) => d.pages.every((p) => !p.lines.length));

async function printHtml(dir: Directory, html: string, name: string, landscape = false) {
  const uri = await htmlToPdf(html, landscape);
  return adopt(dir, uri, name);
}

const RUNNERS: Record<string, Runner> = {
  // ───────────── PDF ─────────────
  'pdf-merge': async (ctx, dir) => {
    const files = await Promise.all(ctx.inputs.map(async (f) => ({ name: f.name, bytes: await readBytes(f.uri), password: ctx.password })));
    const out = await pdf.mergePdfs(files, (p) => ctx.progress(p));
    return { outputs: [await writeFile(dir, `${baseOf(ctx.inputs[0].name)}_merged.pdf`, out)] };
  },
  'pdf-split': async (ctx, dir) => {
    const f = ctx.inputs[0];
    const mode = S(ctx.opts.mode, 'ranges') as pdf.SplitMode;
    const parts = await pdf.splitPdf(f.name, await readBytes(f.uri), mode, mode === 'every' ? S(ctx.opts.every, '1') : S(ctx.opts.ranges), ctx.password);
    const outputs: FileRef[] = [];
    for (let i = 0; i < parts.length; i++) {
      ctx.progress(i / parts.length);
      outputs.push(await writeFile(dir, parts[i].name, parts[i].bytes));
    }
    return { outputs };
  },
  'pdf-extract': async (ctx, dir) => {
    const f = ctx.inputs[0];
    return { outputs: [await writeFile(dir, withSuffix(f.name, 'extract', 'pdf'), await pdf.extractPages(await readBytes(f.uri), S(ctx.opts.pages, '1'), ctx.password))] };
  },
  'pdf-remove': async (ctx, dir) => {
    const f = ctx.inputs[0];
    return { outputs: [await writeFile(dir, withSuffix(f.name, 'edited', 'pdf'), await pdf.removePages(await readBytes(f.uri), S(ctx.opts.pages, '1'), ctx.password))] };
  },
  'pdf-rotate': eachPdf((b, c) => pdf.rotatePdf(b, N(c.opts.angle, 90), S(c.opts.pages, 'all'), c.password), 'rotated'),
  'pdf-reverse': eachPdf((b, c) => pdf.reversePdf(b, c.password), 'reversed'),
  'pdf-flatten': eachPdf((b, c) => pdf.flattenPdf(b, c.password), 'flat'),
  'pdf-nup': eachPdf((b, c) => pdf.nUpPdf(b, S(c.opts.per) === '4' ? 4 : 2, 'a4', c.password), 'nup'),
  'pdf-watermark': eachPdf(
    (b, c) =>
      pdf.watermarkPdf(
        b,
        {
          text: S(c.opts.preset) === 'custom' ? S(c.opts.text) : S(c.opts.preset, 'CONFIDENTIEL'),
          layout: S(c.opts.layout) === 'tile' ? 'tile' : 'center',
          color: S(c.opts.color, '#d33a3a'),
          opacity: N(c.opts.opacity, 0.2),
          pages: S(c.opts.pages, 'all'),
        },
        c.password,
      ),
    'stamped',
  ),
  'pdf-numbers': eachPdf(
    (b, c) => pdf.pageNumbersPdf(b, { position: S(c.opts.position, 'bc') as pdf.NumberPos, format: S(c.opts.format, '{n}'), start: N(c.opts.start, 1), skipFirst: !!c.opts.skipFirst }, c.password),
    'numbered',
  ),
  'pdf-meta': eachPdf(
    (b, c) => pdf.setMetadata(b, { title: S(c.opts.title), author: S(c.opts.author), subject: S(c.opts.subject), keywords: S(c.opts.keywords), clear: !!c.opts.clear }, c.password),
    'meta',
  ),
  'pdf-protect': async (ctx, dir) => {
    const pw = S(ctx.opts.password);
    if (!pw) throw new ToolError('needPassword');
    const outputs: FileRef[] = [];
    for (const f of ctx.inputs) {
      let bytes = await readBytes(f.uri);
      if (await pdf.isEncrypted(bytes)) {
        if (!ctx.password) throw new ToolError('needsPassword');
        bytes = await pdf.unlockPdf(bytes, ctx.password);
      }
      outputs.push(await writeFile(dir, withSuffix(f.name, 'protected', 'pdf'), await pdf.protectPdf(bytes, { password: pw, allowPrint: ctx.opts.allowPrint !== false, allowCopy: !!ctx.opts.allowCopy })));
    }
    return { outputs };
  },
  'pdf-unlock': async (ctx, dir) => {
    const f = ctx.inputs[0];
    const pw = S(ctx.opts.password) || ctx.password || '';
    const bytes = await readBytes(f.uri);
    if (!(await pdf.isEncrypted(bytes))) throw new ToolError('notEncrypted');
    if (!pw) throw new ToolError('needPassword');
    return { outputs: [await writeFile(dir, withSuffix(f.name, 'unlocked', 'pdf'), await pdf.unlockPdf(bytes, pw))] };
  },
  'pdf-duplex': async (ctx, dir) => {
    const [a, b] = ctx.inputs;
    const out = await pdf.interleavePdfs(await readBytes(a.uri), await readBytes(b.uri), ctx.opts.reverse !== false);
    return { outputs: [await writeFile(dir, `${baseOf(a.name)}_complete.pdf`, out)] };
  },
  'pdf-compress': async (ctx, dir) => {
    const level = S(ctx.opts.level, 'strong');
    const outputs: FileRef[] = [];
    let rasterized = false;
    for (let i = 0; i < ctx.inputs.length; i++) {
      const f = ctx.inputs[i];
      const base = i / ctx.inputs.length;
      const step = 1 / ctx.inputs.length;
      const bytes = await readBytes(f.uri);
      let best = await pdf.optimizePdf(bytes, ctx.password);
      if (level !== 'lossless') {
        const { uri, info } = await renderable(f, ctx.password);
        const side = level === 'extreme' ? 1100 : 1650;
        const q = level === 'extreme' ? 45 : 65;
        const pages: { jpg: Uint8Array; w: number; h: number }[] = [];
        for (let p = 0; p < info.pages; p++) {
          ctx.progress(base + (step * p) / info.pages, `${f.name} · ${p + 1}/${info.pages}`);
          const r = await renderPdfPage(uri, p, side, q);
          pages.push({ jpg: await readBytes(r.uri), w: info.sizes[p].w, h: info.sizes[p].h });
        }
        const raster = await pdf.pdfFromRenderedPages(pages);
        // Text-only PDFs are often smaller as vectors: keep whichever is smaller.
        if (raster.length < best.length * 0.9) {
          best = raster;
          rasterized = true;
        }
      }
      outputs.push(await writeFile(dir, withSuffix(f.name, 'compressed', 'pdf'), best));
    }
    const before = total(ctx.inputs);
    const after = total(outputs);
    return { outputs, before, after, notice: after >= before * 0.97 ? 'alreadySmall' : rasterized ? 'rasterized' : undefined };
  },
  'pdf-to-img': async (ctx, dir) => {
    const f = ctx.inputs[0];
    const { uri, info } = await renderable(f, ctx.password);
    const pages = flatRanges(S(ctx.opts.pages, 'all') || 'all', info.pages);
    const fmt = S(ctx.opts.format, 'jpg') === 'png' ? 'png' : 'jpg';
    const side = N(ctx.opts.res, 2000);
    const pad = String(info.pages).length;
    let outputs: FileRef[] = [];
    for (let k = 0; k < pages.length; k++) {
      const p = pages[k];
      ctx.progress(k / pages.length, `${p + 1}/${info.pages}`);
      const r = await renderPdfPage(uri, p, side, 92);
      const name = `${baseOf(f.name)}_p${String(p + 1).padStart(pad, '0')}.${fmt}`;
      if (fmt === 'png') {
        const png = await processImage(r.uri, {}, 'png');
        outputs.push(await adopt(dir, png.uri, name));
      } else outputs.push(await adopt(dir, r.uri, name));
    }
    if (ctx.opts.zip && outputs.length > 1) {
      const zip = zipFiles(await Promise.all(outputs.map(async (o) => ({ name: o.name, bytes: await readBytes(o.uri) }))));
      outputs = [await writeFile(dir, `${baseOf(f.name)}_${fmt}.zip`, zip)];
    }
    return { outputs };
  },
  'img-to-pdf': async (ctx, dir) => {
    const shrink = ctx.opts.shrink !== false;
    const imgs: pdf.PdfImage[] = [];
    for (let i = 0; i < ctx.inputs.length; i++) {
      ctx.progress((i / ctx.inputs.length) * 0.7, ctx.inputs[i].name);
      imgs.push(await pdfImage(ctx.inputs[i], shrink));
    }
    const out = await pdf.imagesToPdf(
      imgs,
      { pageSize: S(ctx.opts.pageSize, 'a4') as pdf.PageSizeKey, orientation: S(ctx.opts.orientation, 'auto') as 'auto', margin: N(ctx.opts.margin, 0) },
      (p) => ctx.progress(0.7 + p * 0.3),
    );
    const name = ctx.inputs.length === 1 ? withExt(ctx.inputs[0].name, 'pdf') : `images_${new Date().toISOString().slice(0, 10)}.pdf`;
    return { outputs: [await writeFile(dir, name, out)], before: total(ctx.inputs) };
  },
  'scan-pdf': async (ctx, dir) => {
    const doc = S(ctx.opts.look, 'doc') === 'doc';
    const imgs: pdf.PdfImage[] = [];
    for (let i = 0; i < ctx.inputs.length; i++) {
      ctx.progress((i / ctx.inputs.length) * 0.8, ctx.inputs[i].name);
      imgs.push(await pdfImage(ctx.inputs[i], true, doc ? 1700 : 2400, doc ? 0.6 : 0.85));
    }
    const out = await pdf.imagesToPdf(imgs, { pageSize: 'a4', orientation: 'auto', margin: 0 });
    return { outputs: [await writeFile(dir, `scan_${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.pdf`, out)] };
  },

  // ───────────── IMAGES ─────────────
  'img-convert': eachImage((f, o) => {
    const to = S(o.to, 'jpg') as ImgFormat;
    return { ops: {}, format: to, quality: N(o.quality, 0.9), suffix: 'converted' };
  }),
  'img-compress': eachImage((f, o) => ({ ops: { maxSide: N(o.maxSide, 1920) }, format: S(o.to, 'jpg') as ImgFormat, quality: N(o.quality, 0.7), suffix: 'small' })),
  'img-resize': async (ctx, dir) => {
    const mode = S(ctx.opts.mode, 'percent');
    const outputs: FileRef[] = [];
    for (let i = 0; i < ctx.inputs.length; i++) {
      const f = ctx.inputs[i];
      ctx.progress(i / ctx.inputs.length, f.name);
      let ops: ImgOps;
      if (mode === 'passport') ops = { aspect: 35 / 45, resize: { width: 413, height: 531 } }; // 35×45 mm @ 300 dpi
      else if (mode === 'exact') ops = { resize: { width: N(ctx.opts.width, 1080), height: N(ctx.opts.height, 1080) } };
      else if (mode === 'width') ops = { resize: { width: N(ctx.opts.width, 1080) } };
      else {
        const { w, h } = await imageSizeOf(f.uri);
        const k = Math.max(1, N(ctx.opts.percent, 50)) / 100;
        ops = { resize: { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) } };
      }
      const fmt = imgFormatOf(f.name);
      const r = await processImage(f.uri, ops, fmt, 0.92);
      outputs.push(await adopt(dir, r.uri, withSuffix(f.name, `${r.width}x${r.height}`, fmt)));
    }
    return { outputs, before: total(ctx.inputs), after: total(outputs) };
  },
  'img-crop': eachImage((f, o) => {
    const a = S(o.aspect, '1:1');
    const [x, y] = a === 'a4' ? [210, 297] : a.split(':').map(Number);
    const fmt = imgFormatOf(f.name);
    return { ops: { aspect: x / y }, format: fmt, quality: 0.92, suffix: a.replace(':', 'x') };
  }),
  'img-rotate': eachImage((f, o) => {
    const fmt = imgFormatOf(f.name);
    const flip = S(o.flip, 'none');
    return { ops: { rotate: N(o.rotate, 90), flip: flip === 'none' ? undefined : (flip as 'horizontal') }, format: fmt, quality: 0.92, suffix: 'rotated' };
  }),
  'img-strip': eachImage((f) => {
    const fmt = imgFormatOf(f.name);
    return { ops: {}, format: fmt, quality: 0.92, suffix: 'clean' };
  }),

  // ───────────── DATA ─────────────
  'sheet-convert': async (ctx, dir) => {
    const outputs: FileRef[] = [];
    for (const f of ctx.inputs) {
      const book = readBook(f.name, await readBytes(f.uri));
      for (const o of convertBook(f.name, book, S(ctx.opts.to, 'csv') as SheetTarget, { sheet: S(ctx.opts.sheet, 'first'), delimiter: S(ctx.opts.delimiter, ';'), encoding: S(ctx.opts.encoding, 'utf8') as 'utf8' }))
        outputs.push(await writeFile(dir, o.name, o.bytes));
    }
    return { outputs };
  },
  'sheet-unl': async (ctx, dir) => {
    const outputs: FileRef[] = [];
    let rows = 0;
    for (const f of ctx.inputs) {
      const book = readBook(f.name, await readBytes(f.uri));
      for (const o of convertBook(f.name, book, 'unl', {
        sheet: S(ctx.opts.sheet, 'first'),
        skipHeader: ctx.opts.skipHeader !== false,
        dateFormat: S(ctx.opts.dateFormat, 'dmy') as 'dmy',
        decimal: S(ctx.opts.decimal, '.') as '.',
        encoding: S(ctx.opts.encoding, 'utf8') as 'utf8',
      })) {
        rows += o.bytes.reduce((n, b) => n + (b === 10 ? 1 : 0), 0);
        outputs.push(await writeFile(dir, o.name, o.bytes));
      }
    }
    return { outputs, text: `${rows} ✓` };
  },
  'sheet-pdf': async (ctx, dir) => {
    const outputs: FileRef[] = [];
    for (let i = 0; i < ctx.inputs.length; i++) {
      const f = ctx.inputs[i];
      ctx.progress(i / ctx.inputs.length, f.name);
      const book = readBook(f.name, await readBytes(f.uri));
      const o = S(ctx.opts.orientation, 'auto');
      const landscape = o === 'landscape' || (o === 'auto' && prefersLandscape(book));
      const html = htmlDoc(bookPrintBody(book, S(ctx.opts.sheet, 'all')), { title: baseOf(f.name), fontSize: 9, extraCss: TABLE_CSS });
      outputs.push(await printHtml(dir, html, withExt(f.name, 'pdf'), landscape));
    }
    return { outputs };
  },
  'json-format': async (ctx, dir) => {
    const outputs: FileRef[] = [];
    for (const f of ctx.inputs) {
      const mode = S(ctx.opts.mode, 'pretty') as 'pretty';
      outputs.push(await writeFile(dir, withSuffix(f.name, mode, 'json'), formatJson(await readText(f.uri), mode)));
    }
    return { outputs, before: total(ctx.inputs), after: total(outputs) };
  },

  // ───────────── DOCS ─────────────
  'word-pdf': async (ctx, dir) => {
    const outputs: FileRef[] = [];
    for (let i = 0; i < ctx.inputs.length; i++) {
      const f = ctx.inputs[i];
      ctx.progress(i / ctx.inputs.length, f.name);
      const body = await docxToHtmlBody(await readBytes(f.uri));
      outputs.push(await printHtml(dir, htmlDoc(body, { title: baseOf(f.name), font: 'serif' }), withExt(f.name, 'pdf')));
    }
    return { outputs };
  },
  'word-text': async (ctx, dir) => {
    const outputs: FileRef[] = [];
    for (const f of ctx.inputs) {
      const bytes = await readBytes(f.uri);
      if (S(ctx.opts.to) === 'html') outputs.push(await writeFile(dir, withExt(f.name, 'html'), htmlDoc(await docxToHtmlBody(bytes), { title: baseOf(f.name) })));
      else outputs.push(await writeFile(dir, withExt(f.name, 'txt'), await docxToText(bytes)));
    }
    return { outputs };
  },
  'text-pdf': async (ctx, dir) => {
    const outputs: FileRef[] = [];
    const style = { font: S(ctx.opts.font, 'sans') as 'sans', fontSize: N(ctx.opts.size, 11) };
    for (let i = 0; i < ctx.inputs.length; i++) {
      const f = ctx.inputs[i];
      ctx.progress(i / ctx.inputs.length, f.name);
      const e = extOf(f.name);
      const text = decodeText(await readBytes(f.uri));
      let html: string;
      if (e === 'html' || e === 'htm') html = text;
      else if (e === 'json') {
        let pretty = text;
        try {
          pretty = formatJson(text);
        } catch {
          // print as-is
        }
        html = htmlDoc(`<pre>${escapeHtml(pretty)}</pre>`, { ...style, title: f.name });
      } else if (e === 'md' || e === 'markdown' || (ctx.opts.markdown !== false && e === 'txt' && /^(#{1,6} |\* |- |\d+\. |> )/m.test(text))) html = markdownToHtml(text, { ...style, title: baseOf(f.name) });
      else html = textToHtml(text, { ...style, title: baseOf(f.name), font: e === 'csv' || e === 'log' || e === 'xml' ? 'mono' : style.font });
      outputs.push(await printHtml(dir, html, withExt(f.name, 'pdf')));
    }
    return { outputs };
  },

  // ───────────── ARCHIVE ─────────────
  'zip-create': async (ctx, dir) => {
    const files = [];
    for (let i = 0; i < ctx.inputs.length; i++) {
      ctx.progress((i / ctx.inputs.length) * 0.8, ctx.inputs[i].name);
      files.push({ name: ctx.inputs[i].name, bytes: await readBytes(ctx.inputs[i].uri) });
    }
    const name = ctx.inputs.length === 1 ? withExt(ctx.inputs[0].name, 'zip') : `archive_${new Date().toISOString().slice(0, 10)}.zip`;
    const zip = zipFiles(files, { password: S(ctx.opts.password) || undefined, encryption: S(ctx.opts.encryption, 'aes') === 'zipcrypto' ? 'zipcrypto' : 'aes' });
    return { outputs: [await writeFile(dir, name, zip)], before: total(ctx.inputs) };
  },
  unzip: async (ctx, dir) => {
    const files = unzipFile(await readBytes(ctx.inputs[0].uri), ctx.password);
    const outputs: FileRef[] = [];
    for (let i = 0; i < files.length; i++) {
      ctx.progress(i / files.length, files[i].name);
      outputs.push(await writeFile(dir, files[i].name, files[i].bytes));
    }
    return { outputs };
  },

  // ───────────── OCR ─────────────
  'ocr-pdf': async (ctx, dir) => {
    const docs = await ocrInputs(ctx);
    const outputs: FileRef[] = [];
    for (const d of docs) {
      let base = d.pdf;
      if (!base) {
        // Photos: one page per (upright) picture, page shaped like the picture.
        const imgs: pdf.PdfImage[] = [];
        for (const u of d.uprightUris ?? []) imgs.push({ bytes: await readBytes(u), type: 'jpg' });
        base = await pdf.imagesToPdf(imgs, { pageSize: 'fit' });
      }
      outputs.push(await writeFile(dir, withSuffix(d.name, 'searchable', 'pdf'), await pdf.addTextLayer(base, d.pages)));
    }
    return { outputs, notice: noText(docs) ? 'noText' : undefined };
  },
  'ocr-text': async (ctx, dir) => {
    const docs = await ocrInputs(ctx);
    const outputs: FileRef[] = [];
    const texts: string[] = [];
    for (const d of docs) {
      const text = ocrToText(d.pages);
      texts.push(text);
      outputs.push(await writeFile(dir, withExt(d.name, 'txt'), text));
    }
    const all = texts.join('\n\n');
    return { outputs, text: all.length > 6000 ? `${all.slice(0, 6000)}…` : all, notice: noText(docs) ? 'noText' : undefined };
  },
  'pdf-word': async (ctx, dir) => {
    const docs = await ocrInputs(ctx);
    const outputs: FileRef[] = [];
    for (const d of docs) outputs.push(await writeFile(dir, withExt(d.name, 'docx'), ocrToDocx(d.pages, baseOf(d.name))));
    return { outputs, notice: noText(docs) ? 'noText' : undefined };
  },
  'pdf-excel': async (ctx, dir) => {
    const docs = await ocrInputs(ctx);
    const outputs: FileRef[] = [];
    for (const d of docs) outputs.push(await writeFile(dir, withExt(d.name, 'xlsx'), ocrToXlsx(d.pages, S(ctx.opts.sheets) === 'one')));
    return { outputs, notice: noText(docs) ? 'noText' : undefined };
  },

  // ───────────── FILES ─────────────
  rename: async (ctx, dir) => {
    const names = renamePlan(ctx.inputs.map((f) => f.name), renameOpts(ctx.opts));
    const outputs: FileRef[] = [];
    for (let i = 0; i < ctx.inputs.length; i++) {
      ctx.progress(i / ctx.inputs.length, names[i]);
      outputs.push(await writeFile(dir, names[i], await readBytes(ctx.inputs[i].uri)));
    }
    return { outputs };
  },

  // ───────────── UTILITIES ─────────────
  hash: async (ctx) => {
    const hashes: NonNullable<RunResult['hashes']> = [];
    for (let i = 0; i < ctx.inputs.length; i++) {
      const f = ctx.inputs[i];
      ctx.progress(i / ctx.inputs.length, f.name);
      const [md5, sha1, sha256, sha512] = await Promise.all([digest(f, 'MD5'), digest(f, 'SHA-1'), digest(f, 'SHA-256'), digest(f, 'SHA-512')]);
      hashes.push({ name: f.name, md5, sha1, sha256, sha512 });
    }
    const text = hashes.map((h) => `${h.name}\nMD5     ${h.md5}\nSHA-1   ${h.sha1}\nSHA-256 ${h.sha256}\nSHA-512 ${h.sha512}`).join('\n\n');
    return { outputs: [], hashes, text };
  },
  base64: async (ctx, dir) => {
    const mode = S(ctx.opts.mode, 'encode');
    const outputs: FileRef[] = [];
    for (const f of ctx.inputs) {
      if (mode === 'decode') {
        const text = (await readText(f.uri)).trim();
        const mime = /^data:([^;,]+)/.exec(text)?.[1];
        const bytes = fromBase64(text);
        if (!bytes.length) throw new ToolError('badBase64');
        const ext = sniff(bytes) ?? (mime ? Object.entries({ pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', txt: 'text/plain', json: 'application/json' }).find(([, m]) => m === mime)?.[0] : undefined) ?? 'bin';
        outputs.push(await writeFile(dir, `${baseOf(f.name).replace(/\.b64$/, '')}_decoded.${ext}`, bytes));
      } else {
        const b64 = toBase64(await readBytes(f.uri));
        const body = mode === 'datauri' ? `data:${f.mime ?? mimeOf(f.name)};base64,${b64}` : b64;
        outputs.push(await writeFile(dir, `${f.name}.b64.txt`, utf8(body)));
      }
    }
    return { outputs, before: total(ctx.inputs), after: total(outputs) };
  },
};

export function renameOpts(o: OptValues): RenameOpts {
  return {
    pattern: S(o.pattern, '{name}'),
    start: N(o.start, 1),
    find: S(o.find) || undefined,
    replace: S(o.replace),
    case: S(o.case, 'keep') as RenameOpts['case'],
    spaces: S(o.spaces, 'keep') as RenameOpts['spaces'],
  };
}

export const hasRunner = (id: string) => id in RUNNERS;

/** Runs a tool into a fresh job folder. */
export async function runTool(id: string, ctx: RunCtx): Promise<RunResult> {
  const r = RUNNERS[id];
  if (!r) throw new ToolError('unknownTool', id);
  const dir = newJobDir();
  try {
    const res = await r(ctx, dir);
    ctx.progress(1);
    if (res.outputs.length || res.hashes) return res;
    throw new ToolError('noOutput');
  } catch (e) {
    try {
      if (!dir.list().length) dir.delete();
    } catch {
      // ignore
    }
    throw e;
  }
}

