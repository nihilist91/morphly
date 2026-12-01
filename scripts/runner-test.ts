// End-to-end tool runs with real files, platform layer swapped for Node + CLI stand-ins.
// Local only (needs ImageMagick, poppler, LibreOffice): npx tsx --tsconfig scripts/tsconfig.local.json scripts/runner-test.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webcrypto } from 'node:crypto';
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { strToU8, zipSync } from 'fflate';
import * as XLSX from 'xlsx';
import { ref } from './mocks/files';
import { runTool, type RunCtx } from '@/tools/runners';
import { runSteps } from '@/tools/pipeline';
import { defaultOptions, TOOL_BY_ID } from '@/tools/catalog';
import { pdfInfo } from '@/engine/pdf';

if (!globalThis.crypto) (globalThis as { crypto?: unknown }).crypto = webcrypto;
const dir = mkdtempSync(join(tmpdir(), 'fx-'));
const put = (name: string, data: Uint8Array | string) => {
  const f = join(dir, name);
  writeFileSync(f, data);
  return ref(f);
};
const run = (id: string, inputs: ReturnType<typeof ref>[], opts: Record<string, string | boolean> = {}, password?: string) =>
  runTool(id, { inputs, opts: { ...defaultOptions(TOOL_BY_ID[id]), ...opts }, password, progress: () => {} } as RunCtx);
const p = (uri: string) => uri.replace('file://', '');
const text = (uri: string, extra: string[] = []) => execFileSync('pdftotext', [...extra, p(uri), '-'], { encoding: 'utf8' });
const dims = (uri: string) => execFileSync('identify', ['-format', '%w %h', p(uri)], { encoding: 'utf8' });

async function pdfWith(pages: number, label: string, photo?: Uint8Array) {
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  const img = photo ? await d.embedJpg(photo) : null;
  for (let i = 1; i <= pages; i++) {
    const pg = d.addPage([595, 842]);
    pg.drawText(`${label} ${i}`, { x: 60, y: 760, size: 30, font: f });
    if (img) pg.drawImage(img, { x: 40, y: 60, width: 515, height: 640 });
  }
  return d.save();
}

async function main() {
  const steps: string[] = [];
  const ok = (s: string) => {
    steps.push(s);
    console.log('  ✓', s);
  };
  // a big noisy photo makes compression measurable
  execFileSync('convert', ['-size', '1800x2400', 'plasma:', '-quality', '95', join(dir, 'photo.jpg')]);
  const photo = new Uint8Array(readFileSync(join(dir, 'photo.jpg')));
  execFileSync('python3', ['-c', `from PIL import Image\nim=Image.new('RGB',(400,200),'blue'); ex=Image.Exif(); ex[0x0112]=6; im.save('${join(dir, 'rot.jpg')}',exif=ex.tobytes())`]);

  const a = put('a.pdf', await pdfWith(3, 'Alpha'));
  const b = put('b.pdf', await pdfWith(2, 'Beta'));
  const scan = put('scan.pdf', await pdfWith(4, 'Scan', photo));

  let r = await run('pdf-merge', [a, b]);
  assert.match(text(r.outputs[0].uri), /Alpha 3[\s\S]*Beta 1/);
  ok('merge');

  r = await run('pdf-split', [a], { mode: 'each' });
  assert.equal(r.outputs.length, 3);
  ok('split each');

  r = await run('pdf-compress', [scan], { level: 'strong' });
  assert.ok(r.after! < r.before! * 0.6, `compress ${r.before} → ${r.after}`);
  assert.equal(r.notice, 'rasterized');
  assert.equal((await pdfInfo(new Uint8Array(readFileSync(p(r.outputs[0].uri))))).pages, 4);
  console.log(`     ${Math.round(r.before! / 1024)} KB → ${Math.round(r.after! / 1024)} KB`);
  r = await run('pdf-compress', [a], { level: 'strong' });
  assert.notEqual(r.notice, 'rasterized', 'text-only PDFs stay vector');
  ok('compress (scan rasterized, text kept vector)');

  r = await run('pdf-to-img', [a], { res: '1200', format: 'png' });
  assert.equal(r.outputs.length, 3);
  assert.match(r.outputs[0].name, /a_p1\.png/);
  assert.match(dims(r.outputs[0].uri), /^84[89] 1200$/);
  r = await run('pdf-to-img', [a], { res: '2000', zip: true, pages: '2-3' });
  assert.equal(r.outputs.length, 1);
  assert.match(r.outputs[0].name, /\.zip$/);
  ok('pdf → images (png sizes, zip bundle, page subset)');

  const rot = ref(join(dir, 'rot.jpg'));
  r = await run('img-to-pdf', [rot, ref(join(dir, 'photo.jpg'))], { shrink: false });
  const info = await pdfInfo(new Uint8Array(readFileSync(p(r.outputs[0].uri))));
  assert.equal(info.pages, 2);
  // EXIF-rotated 400×200 landscape becomes upright portrait → portrait A4 page
  assert.ok(info.sizes[0].h > info.sizes[0].w);
  ok('images → PDF (EXIF orientation respected)');

  const locked = await run('pdf-protect', [a], { password: 'tgr2026' });
  await assert.rejects(() => run('pdf-rotate', locked.outputs), (e: { code?: string }) => e.code === 'needsPassword');
  r = await run('pdf-rotate', locked.outputs, { angle: '90' }, 'tgr2026');
  assert.match(text(r.outputs[0].uri), /Alpha 1/);
  r = await run('pdf-unlock', locked.outputs, { password: 'tgr2026' });
  assert.match(text(r.outputs[0].uri), /Alpha 2/);
  r = await run('pdf-compress', locked.outputs, { level: 'extreme' }, 'tgr2026');
  assert.equal(r.outputs.length, 1);
  ok('protect → needs password → run with password → unlock');

  r = await run('pdf-watermark', [a], { preset: 'custom', text: 'COPIE CONFORME' });
  assert.match(text(r.outputs[0].uri, ['-raw']).replace(/\s/g, ''), /COPIECONFORME/);
  r = await run('pdf-numbers', [a], { format: 'Page {n} sur {total}' });
  assert.match(text(r.outputs[0].uri), /Page 3 sur 3/);
  ok('watermark + page numbers');

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['RIB', 'Nom', 'Montant'],
      ['007780000123456789012345', 'Société Atlas', 1250.5],
      ['011810000987654321098765', 'مقاولة الصحراء', 300],
    ]),
    'Virements',
  );
  const x = put('bordereau.xlsx', new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })));
  r = await run('sheet-unl', [x], { encoding: 'utf8' });
  assert.equal(readFileSync(p(r.outputs[0].uri), 'utf8'), '007780000123456789012345|Société Atlas|1250.5|\n011810000987654321098765|مقاولة الصحراء|300|\n');
  assert.equal(r.text, '2 ✓');
  r = await run('sheet-convert', [x], { to: 'csv', delimiter: ';' });
  assert.match(readFileSync(p(r.outputs[0].uri), 'utf8'), /^﻿RIB;Nom;Montant/);
  r = await run('sheet-pdf', [x]);
  assert.match(text(r.outputs[0].uri), /Société Atlas/);
  ok('Excel → UNL / CSV / PDF');

  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const docx = zipSync({
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    'word/document.xml': strToU8(`<?xml version="1.0"?><w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>Attestation de travail</w:t></w:r></w:p></w:body></w:document>`),
  });
  r = await run('word-pdf', [put('attestation.docx', docx)]);
  assert.match(text(r.outputs[0].uri), /Attestation de travail/);
  ok('Word → PDF');

  r = await run('text-pdf', [put('note.md', '# Titre\n\nTexte **gras** et liste:\n\n- un\n- deux\n')]);
  assert.match(text(r.outputs[0].uri), /Titre[\s\S]*gras/);
  ok('Markdown → PDF');

  r = await run('img-compress', [ref(join(dir, 'photo.jpg'))], { quality: '0.5', maxSide: '1280' });
  assert.ok(r.after! < r.before!);
  assert.equal(dims(r.outputs[0].uri), '960 1280');
  r = await run('img-crop', [ref(join(dir, 'photo.jpg'))], { aspect: '1:1' });
  assert.equal(dims(r.outputs[0].uri), '1800 1800');
  ok('image compress / crop');

  r = await run('zip-create', [a, b, ref(join(dir, 'photo.jpg'))]);
  const un = await run('unzip', r.outputs);
  assert.deepEqual(un.outputs.map((o) => o.name).sort(), ['a.pdf', 'b.pdf', 'photo.jpg']);
  r = await run('hash', [a]);
  assert.equal(r.hashes![0].sha256, execFileSync('sha256sum', [p(a.uri)], { encoding: 'utf8' }).split(' ')[0]);
  const enc = await run('base64', [b], { mode: 'datauri' });
  const dec = await run('base64', enc.outputs, { mode: 'decode' });
  assert.deepEqual(readFileSync(p(dec.outputs[0].uri)), readFileSync(p(b.uri)));
  ok('zip ⇄ unzip, SHA-256, base64 data URI round-trip');

  // A "scanned" invoice: rendered to an image so only OCR can read it.
  const inv = await PDFDocument.create();
  const ivf = await inv.embedFont(StandardFonts.Helvetica);
  const ivp = inv.addPage([595, 842]);
  ivp.drawText('FACTURE N 2026-117', { x: 60, y: 760, size: 26, font: ivf });
  ivp.drawText('Designation', { x: 60, y: 690, size: 14, font: ivf });
  ivp.drawText('Montant', { x: 400, y: 690, size: 14, font: ivf });
  ivp.drawText('Papier A4', { x: 60, y: 660, size: 14, font: ivf });
  ivp.drawText('1 250,50', { x: 400, y: 660, size: 14, font: ivf });
  ivp.drawText('Toner', { x: 60, y: 630, size: 14, font: ivf });
  ivp.drawText('300,00', { x: 400, y: 630, size: 14, font: ivf });
  const vector = put('invoice_vector.pdf', await inv.save());
  execFileSync('pdftoppm', ['-r', '150', '-png', '-singlefile', p(vector.uri), join(dir, 'invoice_scan')]);
  const scanImg = ref(join(dir, 'invoice_scan.png'));
  const scanned = await run('img-to-pdf', [scanImg], { shrink: false, pageSize: 'a4' });
  assert.equal(text(scanned.outputs[0].uri).trim(), '', 'image-only PDF has no text before OCR');

  r = await run('ocr-pdf', scanned.outputs);
  assert.match(text(r.outputs[0].uri), /FACTURE/);
  r = await run('ocr-pdf', [scanImg]);
  assert.match(text(r.outputs[0].uri), /Toner/);
  r = await run('ocr-text', [scanImg]);
  assert.match(r.text!, /FACTURE N 2026-117/);
  r = await run('pdf-word', scanned.outputs);
  execFileSync('libreoffice', ['--headless', '--convert-to', 'txt:Text', '--outdir', dir, p(r.outputs[0].uri)], { stdio: 'ignore' });
  assert.match(readFileSync(join(dir, r.outputs[0].name.replace(/\.docx$/, '.txt')), 'utf8'), /FACTURE[\s\S]*Toner/);
  r = await run('pdf-excel', scanned.outputs);
  const xb = XLSX.read(readFileSync(p(r.outputs[0].uri)));
  const rows = XLSX.utils.sheet_to_json<unknown[]>(xb.Sheets[xb.SheetNames[0]], { header: 1 });
  assert.ok(rows.some((row) => row[0] === 'Papier A4' && row[1] === 1250.5), JSON.stringify(rows));
  ok('OCR: searchable PDF (from scan PDF and photo), text, Word, Excel table with numbers');

  r = await run('rename', [a, b], { pattern: 'Dossier_{n}', start: '7' });
  assert.deepEqual(r.outputs.map((o) => o.name), ['Dossier_7.pdf', 'Dossier_8.pdf']);
  const lockedZip = await run('zip-create', [a, b], { password: 'tgr', encryption: 'aes' });
  await assert.rejects(() => run('unzip', lockedZip.outputs), (e: { code?: string }) => e.code === 'needsPassword');
  r = await run('unzip', lockedZip.outputs, {}, 'tgr');
  assert.equal(r.outputs.length, 2);
  ok('batch rename + password ZIP → unzip asks for password');

  const recipe = await runSteps(
    [
      { toolId: 'img-to-pdf', opts: defaultOptions(TOOL_BY_ID['img-to-pdf']) },
      { toolId: 'pdf-compress', opts: { level: 'strong' } },
      { toolId: 'pdf-protect', opts: { allowPrint: true } },
    ],
    [ref(join(dir, 'photo.jpg')), rot],
    { passwords: { 2: 'secret' }, onStep: () => {} },
  );
  assert.equal(recipe.outputs.length, 1);
  assert.match(text(recipe.outputs[0].uri, ['-upw', 'secret']), /^/);
  await assert.rejects(() => runSteps([{ toolId: 'img-compress', opts: {} }], [a], { onStep: () => {} }), (e: { code?: string }) => e.code === 'chainMismatch');
  ok('recipe: photos → PDF → compress → protect');

  console.log(`\n${steps.length} runner groups passed`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
