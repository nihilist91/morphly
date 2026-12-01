// Node stand-in for src/platform/media.ts using ImageMagick, poppler and LibreOffice (local runner tests only).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ToolError } from '../../src/engine/bytes';

export type ImgFormat = 'jpg' | 'png' | 'webp';
export interface ImgOps {
  maxSide?: number;
  resize?: { width?: number; height?: number };
  rotate?: number;
  flip?: 'horizontal' | 'vertical';
  crop?: { originX: number; originY: number; width: number; height: number };
  aspect?: number;
}
const tmp = () => mkdtempSync(join(tmpdir(), 'mm-'));
const p = (uri: string) => uri.replace(/^file:\/\//, '');
const dims = (f: string) => execFileSync('identify', ['-format', '%w %h', f], { encoding: 'utf8' }).split(' ').map(Number);

export async function imageSizeOf(uri: string) {
  const f = join(tmp(), 'o.png');
  execFileSync('convert', [p(uri), '-auto-orient', f]);
  const [w, h] = dims(f);
  return { w, h };
}
export async function processImage(uri: string, ops: ImgOps, format: ImgFormat, quality = 0.9) {
  const out = join(tmp(), `out.${format}`);
  const args = [p(uri), '-auto-orient', '-strip'];
  if (ops.rotate) args.push('-rotate', String(ops.rotate));
  if (ops.flip) args.push(ops.flip === 'horizontal' ? '-flop' : '-flip');
  if (ops.aspect) args.push('-gravity', 'center', '-crop', `${ops.aspect}:1`); // IM7 aspect crop syntax
  if (ops.resize) args.push('-resize', `${ops.resize.width ?? ''}x${ops.resize.height ?? ''}${ops.resize.width && ops.resize.height ? '!' : ''}`);
  else if (ops.maxSide) args.push('-resize', `${ops.maxSide}x${ops.maxSide}>`);
  args.push('-quality', String(Math.round(quality * 100)), out);
  try {
    execFileSync('convert', args);
  } catch (e) {
    throw new ToolError('badImage', String(e));
  }
  const [width, height] = dims(out);
  return { uri: `file://${out}`, width, height };
}
export async function renderPdfPage(uri: string, page: number, maxSide: number, quality = 85) {
  const d = tmp();
  execFileSync('pdftoppm', ['-f', String(page + 1), '-l', String(page + 1), '-scale-to', String(maxSide), '-jpeg', '-jpegopt', `quality=${quality}`, p(uri), join(d, 'p')]);
  const f = join(d, readdirSync(d)[0]);
  const [width, height] = dims(f);
  return { uri: `file://${f}`, width, height };
}
export async function renderPdfThumbs(uri: string, maxSide = 360) {
  const n = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [p(uri)], { encoding: 'utf8' }))?.[1] ?? 1);
  return Promise.all(Array.from({ length: n }, (_, i) => renderPdfPage(uri, i, maxSide)));
}
export async function htmlToPdf(html: string, landscape = false): Promise<string> {
  const d = tmp();
  writeFileSync(join(d, 'doc.html'), html);
  execFileSync('libreoffice', ['--headless', '--convert-to', 'pdf:writer_web_pdf_Export', '--outdir', d, join(d, 'doc.html')], { stdio: 'ignore', timeout: 120000 });
  void landscape;
  return `file://${join(d, 'doc.pdf')}`;
}
