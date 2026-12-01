// Native image work (expo-image-manipulator), PDF page rendering (Android PdfRenderer) and HTML → PDF (expo-print).
import { ImageManipulator, SaveFormat, type ImageResult } from 'expo-image-manipulator';
import * as Print from 'expo-print';
import PdfThumbnail from 'react-native-pdf-thumbnail';
import { ToolError } from '@/engine/bytes';

export type ImgFormat = 'jpg' | 'png' | 'webp';
const FMT: Record<ImgFormat, SaveFormat> = { jpg: SaveFormat.JPEG, png: SaveFormat.PNG, webp: SaveFormat.WEBP };

export interface ImgOps {
  /** Longest side limit in px (0 = keep) */
  maxSide?: number;
  resize?: { width?: number; height?: number };
  rotate?: number;
  flip?: 'horizontal' | 'vertical';
  crop?: { originX: number; originY: number; width: number; height: number };
  /** Center-crop to this aspect ratio (w/h) */
  aspect?: number;
}

export async function imageSizeOf(uri: string) {
  try {
    const ref = await ImageManipulator.manipulate(uri).renderAsync();
    return { w: ref.width, h: ref.height };
  } catch (e) {
    throw new ToolError('badImage', String((e as Error)?.message ?? e));
  }
}

/** Decodes any supported image (HEIC, WEBP, PNG, JPG…), applies ops and re-encodes. Metadata (EXIF/GPS) is never copied. */
export async function processImage(uri: string, ops: ImgOps, format: ImgFormat, quality = 0.9): Promise<ImageResult> {
  let ref;
  try {
    ref = await ImageManipulator.manipulate(uri).renderAsync();
  } catch (e) {
    throw new ToolError('badImage', String((e as Error)?.message ?? e));
  }
  let w = ref.width;
  let h = ref.height;
  const ctx = ImageManipulator.manipulate(ref);
  if (ops.rotate) {
    ctx.rotate(ops.rotate);
    if (ops.rotate % 180) [w, h] = [h, w];
  }
  if (ops.flip) ctx.flip(ops.flip);
  if (ops.aspect) {
    const target = ops.aspect;
    let cw = w;
    let ch = Math.round(w / target);
    if (ch > h) {
      ch = h;
      cw = Math.round(h * target);
    }
    ctx.crop({ originX: Math.floor((w - cw) / 2), originY: Math.floor((h - ch) / 2), width: cw, height: ch });
    [w, h] = [cw, ch];
  }
  if (ops.crop) {
    ctx.crop(ops.crop);
    [w, h] = [ops.crop.width, ops.crop.height];
  }
  if (ops.resize) ctx.resize(ops.resize);
  else if (ops.maxSide && Math.max(w, h) > ops.maxSide) ctx.resize(w >= h ? { width: ops.maxSide } : { height: ops.maxSide });
  const out = await ctx.renderAsync();
  return out.saveAsync({ format: FMT[format], compress: format === 'png' ? 1 : quality });
}

// ---------- PDF pages → JPEG ----------
const pdfErr = (e: unknown) => {
  const code = (e as { code?: string })?.code;
  if (code === 'PASSWORD_PROTECTED') return new ToolError('needsPassword');
  if (code === 'OUT_OF_MEMORY') return new ToolError('tooBig');
  if (code === 'INVALID_FILE') return new ToolError('badPdf');
  return new ToolError('renderFailed', String((e as Error)?.message ?? e));
};

/** Renders one page (0-based) so its longest side is `maxSide` px. */
export async function renderPdfPage(uri: string, page: number, maxSide: number, quality = 85) {
  try {
    return await PdfThumbnail.generate(uri, page, { quality, maxWidth: maxSide, maxHeight: maxSide });
  } catch (e) {
    throw pdfErr(e);
  }
}

export async function renderPdfThumbs(uri: string, maxSide = 360) {
  try {
    return await PdfThumbnail.generateAllPages(uri, { quality: 70, maxWidth: maxSide, maxHeight: maxSide });
  } catch (e) {
    throw pdfErr(e);
  }
}

// ---------- HTML → PDF ----------
const A4 = { w: 595, h: 842 };
export async function htmlToPdf(html: string, landscape = false): Promise<string> {
  try {
    const r = await Print.printToFileAsync({ html, width: landscape ? A4.h : A4.w, height: landscape ? A4.w : A4.h });
    return r.uri;
  } catch (e) {
    throw new ToolError('printFailed', String((e as Error)?.message ?? e));
  }
}
