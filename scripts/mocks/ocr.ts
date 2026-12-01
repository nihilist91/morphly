// Node stand-in for src/platform/ocr.ts: Tesseract instead of ML Kit (local runner tests only).
import { execFileSync } from 'node:child_process';
import type { OcrLine, OcrPage } from '../../src/engine/ocr';
import { processImage, renderPdfPage } from './media';

export const nativeAvailable = true;
const p = (uri: string) => uri.replace(/^file:\/\//, '');

export async function ocrUri(uri: string): Promise<OcrPage> {
  const tsv = execFileSync('tesseract', [p(uri), '-', '--psm', '3', 'tsv'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const rows = tsv.trim().split('\n').slice(1).map((r) => r.split('\t'));
  const page = rows.find((r) => r[0] === '1')!;
  const groups = new Map<string, OcrLine>();
  for (const r of rows) {
    if (r[0] !== '5' || !r[11]?.trim()) continue;
    const [left, top, w, h] = r.slice(6, 10).map(Number);
    const key = `${r[2]}-${r[3]}-${r[4]}`;
    const g = groups.get(key);
    if (!g) groups.set(key, { text: r[11], left, top, right: left + w, bottom: top + h, block: Number(r[2]) * 100 + Number(r[3]), words: [{ text: r[11], left, right: left + w }] });
    else {
      g.text += ` ${r[11]}`;
      g.words!.push({ text: r[11], left, right: left + w });
      g.left = Math.min(g.left, left);
      g.top = Math.min(g.top, top);
      g.right = Math.max(g.right, left + w);
      g.bottom = Math.max(g.bottom, top + h);
    }
  }
  return { width: Number(page[8]), height: Number(page[9]), lines: [...groups.values()] };
}
export async function ocrPhoto(uri: string, maxSide = 2600) {
  const upright = await processImage(uri, { maxSide }, 'jpg', 0.9);
  return { page: await ocrUri(upright.uri), uprightUri: upright.uri };
}
export async function ocrPdf(uri: string, pages: number, onPage?: (i: number) => void) {
  const out: OcrPage[] = [];
  for (let i = 0; i < pages; i++) {
    onPage?.(i);
    out.push(await ocrUri((await renderPdfPage(uri, i, 2000, 92)).uri));
  }
  return out;
}
export async function scan() {
  return null;
}
