// On-device OCR (ML Kit, Latin script) and Google's document scanner, via modules/morphly-native.
import { available, recognizeText, scanDocument } from '../../modules/morphly-native';
import { ToolError } from '@/engine/bytes';
import type { OcrPage } from '@/engine/ocr';
import { processImage, renderPdfPage } from './media';

export const nativeAvailable = available;

const nativeErr = (e: unknown, fallback: string) => {
  const code = (e as { code?: string })?.code;
  if (code === 'ERR_UNAVAILABLE') return new ToolError('ocrUnavailable');
  if (code === 'ERR_SCANNER_UNAVAILABLE') return new ToolError('scannerUnavailable');
  return new ToolError(fallback, String((e as Error)?.message ?? e));
};

/** OCR an upright image (no EXIF rotation pending). */
export async function ocrUri(uri: string): Promise<OcrPage> {
  try {
    const r = await recognizeText(uri);
    return { width: r.width, height: r.height, lines: r.lines };
  } catch (e) {
    throw nativeErr(e, 'ocrFailed');
  }
}

/** Photos are re-encoded upright first, so OCR boxes and the PDF page line up. Returns the upright copy too. */
export async function ocrPhoto(uri: string, maxSide = 2600): Promise<{ page: OcrPage; uprightUri: string }> {
  const upright = await processImage(uri, { maxSide }, 'jpg', 0.9);
  return { page: await ocrUri(upright.uri), uprightUri: upright.uri };
}

/** Renders each PDF page (2000 px is a good OCR size) and reads it. */
export async function ocrPdf(uri: string, pages: number, onPage?: (i: number) => void): Promise<OcrPage[]> {
  const out: OcrPage[] = [];
  for (let i = 0; i < pages; i++) {
    onPage?.(i);
    const img = await renderPdfPage(uri, i, 2000, 92);
    out.push(await ocrUri(img.uri));
  }
  return out;
}

export async function scan(pageLimit = 0, galleryImport = true) {
  try {
    return await scanDocument(pageLimit, galleryImport);
  } catch (e) {
    throw nativeErr(e, 'scanFailed');
  }
}
