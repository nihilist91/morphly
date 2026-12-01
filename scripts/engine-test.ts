// Pure-engine tests (Node). Run: npm test
// Extra checks with poppler/qpdf run only when those CLIs are installed.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webcrypto } from 'node:crypto';
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { strToU8, zipSync } from 'fflate';
import * as XLSX from 'xlsx';
import { fromBase64, fromUtf8, kindOf, safeName, sniff, toBase64, uniqueNames, utf8, withSuffix } from '../src/engine/bytes';
import { flatRanges, parseRanges } from '../src/engine/ranges';
import * as pdf from '../src/engine/pdf';
import { convertBook, formatJson, guessDelimiter, readBook, toUnl } from '../src/engine/data';
import { docxToHtmlBody, docxToText, isRtlText, markdownToHtml, transformText } from '../src/engine/text';
import { unzipFile, zipFiles } from '../src/engine/archive';
import { imageSize, jpegOrientation } from '../src/engine/png';
import { parseScanned, qrMatrix, qrPayload, qrPng, qrSvg } from '../src/engine/qr';
import { amountInWords, arInt, enInt, frInt, parseAmount } from '../src/engine/words';
import { convertUnit, fmtNum } from '../src/engine/units';
import { extractUrl, looksLikeHtml, resolveLink } from '../src/engine/links';
import { renamePlan } from '../src/engine/rename';
import { isEncryptedZip } from '../src/engine/zipcrypt';
import { cellValue, ocrToDocx, ocrToText, ocrToXlsx, tableFromPage, type OcrPage } from '../src/engine/ocr';
import { TOOLS, toolsFor, chainTargets } from '../src/tools/catalog';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { ar } from '../src/i18n/ar';

if (!globalThis.crypto) (globalThis as { crypto?: unknown }).crypto = webcrypto;

const dir = mkdtempSync(join(tmpdir(), 'morphly-'));
const has = (bin: string) => {
  try {
    execFileSync('which', [bin], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
const POPPLER = has('pdftotext');
let pyz: boolean | null = null;
const hasPyzipper = () => {
  if (pyz === null) {
    try {
      execFileSync('python3', ['-c', 'import pyzipper'], { stdio: 'ignore' });
      pyz = true;
    } catch {
      pyz = false;
    }
  }
  return pyz;
};
const QPDF = has('qpdf');
const textOf = (b: Uint8Array, extra: string[] = []) => {
  const f = join(dir, `t${Math.random().toString(36).slice(2)}.pdf`);
  writeFileSync(f, b);
  return execFileSync('pdftotext', [...extra, '-layout', f, '-'], { encoding: 'utf8' });
};
let passed = 0;
const ok = (name: string) => {
  passed++;
  console.log('  ✓', name);
};

async function samplePdf(n: number, label = 'Page', landscapeAt?: number) {
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= n; i++) {
    const p = d.addPage(i === landscapeAt ? [842, 595] : [595, 842]);
    p.drawText(`${label} ${i}`, { x: 60, y: 700, size: 28, font: f });
  }
  return d.save();
}

async function main() {
  console.log('bytes');
  assert.equal(toBase64(utf8('Morphly ✓ مرحبا')), Buffer.from('Morphly ✓ مرحبا').toString('base64'));
  assert.equal(fromUtf8(fromBase64(Buffer.from('héllo').toString('base64'))), 'héllo');
  assert.equal(fromUtf8(fromBase64('data:text/plain;base64,aGk=')), 'hi');
  for (let len = 0; len < 9; len++) {
    const b = new Uint8Array(len).map((_, i) => i * 37);
    assert.deepEqual(fromBase64(toBase64(b)), b);
  }
  assert.equal(kindOf('Bordereau.XLSX'), 'sheet');
  assert.equal(withSuffix('a.b.pdf', 'small'), 'a.b_small.pdf');
  assert.equal(safeName('a/b:c?.pdf'), 'a_b_c_.pdf');
  assert.deepEqual(
    uniqueNames([{ name: 'a.pdf' }, { name: 'A.pdf' }, { name: 'b.pdf' }]).map((f) => f.name),
    ['a.pdf', 'A (2).pdf', 'b.pdf'],
  );
  ok('base64, names, kinds');

  console.log('ranges');
  assert.deepEqual(parseRanges('1-3, 5, 8-', 10), [[0, 1, 2], [4], [7, 8, 9]]);
  assert.deepEqual(flatRanges('odd', 5), [0, 2, 4]);
  assert.deepEqual(flatRanges('even', 5), [1, 3]);
  assert.deepEqual(flatRanges('last', 7), [6]);
  assert.deepEqual(flatRanges('-2', 7), [0, 1]);
  assert.deepEqual(flatRanges('٣-٤', 7), [2, 3]);
  assert.deepEqual(flatRanges('3-1', 5), [2, 1, 0]);
  assert.throws(() => parseRanges('9', 5));
  assert.throws(() => parseRanges('abc', 5));
  ok('page ranges');

  console.log('pdf');
  const p5 = await samplePdf(5);
  const p3 = await samplePdf(3, 'Other');
  const merged = await pdf.mergePdfs([
    { name: 'a.pdf', bytes: p5 },
    { name: 'b.pdf', bytes: p3 },
  ]);
  assert.equal((await pdf.pdfInfo(merged)).pages, 8);
  assert.equal(sniff(merged), 'pdf');
  if (POPPLER) assert.match(textOf(merged), /Page 5[\s\S]*Other 1/);
  ok('merge 5+3 = 8 pages');

  const parts = await pdf.splitPdf('doc.pdf', p5, 'ranges', '1-2, 4-');
  assert.deepEqual(
    parts.map((p) => p.name),
    ['doc_p1-2.pdf', 'doc_p4-5.pdf'],
  );
  assert.equal((await pdf.pdfInfo(parts[1].bytes)).pages, 2);
  assert.equal((await pdf.splitPdf('d.pdf', p5, 'each', '')).length, 5);
  assert.equal((await pdf.splitPdf('d.pdf', p5, 'every', '2')).length, 3);
  if (POPPLER) assert.match(textOf(parts[1].bytes), /Page 4[\s\S]*Page 5/);
  ok('split ranges / each / every');

  const ex = await pdf.extractPages(p5, '5,1');
  if (POPPLER) assert.match(textOf(ex), /Page 5[\s\S]*Page 1/);
  const rm = await pdf.removePages(p5, '2-3');
  assert.equal((await pdf.pdfInfo(rm)).pages, 3);
  await assert.rejects(() => pdf.removePages(p5, 'all'));
  ok('extract & remove');

  const rot = await pdf.rotatePdf(p5, 90, '2');
  const ri = await pdf.pdfInfo(rot);
  assert.equal(ri.sizes[1].rotation, 90);
  assert.equal(ri.sizes[0].rotation, 0);
  assert.equal(ri.sizes[1].w, 842);
  const reo = await pdf.reorderPdf(p5, [{ src: 4 }, { src: 0, rotate: 180 }, { src: 0 }]);
  const reoi = await pdf.pdfInfo(reo);
  assert.equal(reoi.pages, 3);
  assert.equal(reoi.sizes[1].rotation, 180);
  if (POPPLER) assert.match(textOf(await pdf.reversePdf(p3)), /Other 3[\s\S]*Other 2[\s\S]*Other 1/);
  ok('rotate / reorder / reverse');

  const fronts = await samplePdf(3, 'Front');
  const backs = await samplePdf(3, 'Back');
  const duplex = await pdf.interleavePdfs(fronts, backs, true);
  if (POPPLER) assert.match(textOf(duplex), /Front 1[\s\S]*Back 3[\s\S]*Front 2[\s\S]*Back 2[\s\S]*Front 3[\s\S]*Back 1/);
  const nup = await pdf.nUpPdf(p5, 4);
  assert.equal((await pdf.pdfInfo(nup)).pages, 2);
  const nup2 = await pdf.nUpPdf(p5, 2);
  const n2 = await pdf.pdfInfo(nup2);
  assert.equal(n2.pages, 3);
  assert.ok(n2.sizes[0].w > n2.sizes[0].h, '2-up sheets are landscape');
  ok('interleave duplex + n-up');

  // tiny real JPEG/PNG for images → PDF
  const png = qrPng(qrMatrix('morphly'), { scale: 4 });
  const imgPdf = await pdf.imagesToPdf(
    [
      { bytes: png, type: 'png' },
      { bytes: png, type: 'png' },
    ],
    { pageSize: 'a4', margin: 20 },
  );
  const ii = await pdf.pdfInfo(imgPdf);
  assert.equal(ii.pages, 2);
  assert.equal(Math.round(ii.sizes[0].w), 595);
  const fit = await pdf.pdfInfo(await pdf.imagesToPdf([{ bytes: png, type: 'png' }], { pageSize: 'fit' }));
  assert.equal(Math.round(fit.sizes[0].w), Math.round(fit.sizes[0].h));
  ok('images → PDF (A4 + fit)');

  const wm = await pdf.watermarkPdf(rot, { text: 'CONFIDENTIEL', opacity: 0.3 });
  const wmt = await pdf.watermarkPdf(p3, { text: 'COPIE — مرحبا', layout: 'tile' });
  if (POPPLER) {
    assert.match(textOf(wm).replace(/\s/g, ''), /CONFIDENTIEL/);
    assert.match(textOf(wmt).replace(/\s/g, ''), /\?{5}/, 'Arabic letters replaced, no crash');
  }
  ok('watermark (center, tiled, rotated page, non-Latin safe)');

  const num = await pdf.pageNumbersPdf(rot, { format: 'Page {n} / {total}', position: 'br', skipFirst: true });
  if (POPPLER) {
    const t = textOf(num);
    assert.match(t, /Page 1 \/ 4/);
    assert.match(t, /Page 4 \/ 4/);
    assert.doesNotMatch(t, /Page 5 \/ /);
  }
  ok('page numbers (skip first, rotated page)');

  const signed = await pdf.signPdf(p3, { paths: ['M 10 50 C 40 10, 60 90, 90 40 L 140 60', 'M 20 70 L 150 70'], padW: 160, padH: 100 }, { pages: 'last', box: { x: 0.6, y: 0.8, w: 0.3 } });
  assert.ok(signed.length > p3.length);
  ok('vector signature');

  const meta = await pdf.setMetadata(p3, { title: 'Bordereau', author: 'TGR', keywords: 'a, b', clear: true });
  const mi = await pdf.pdfInfo(meta);
  assert.equal(mi.title, 'Bordereau');
  assert.equal(mi.author, 'TGR');
  ok('metadata');

  const locked = await pdf.protectPdf(p3, { password: 's3cret', allowPrint: true });
  assert.equal(await pdf.isEncrypted(locked), true);
  await assert.rejects(() => pdf.pdfInfo(locked), (e: { code?: string }) => e.code === 'needsPassword');
  await assert.rejects(() => pdf.unlockPdf(locked, 'nope'));
  const unlocked = await pdf.unlockPdf(locked, 's3cret');
  assert.equal(await pdf.isEncrypted(unlocked), false);
  if (POPPLER) {
    assert.match(textOf(locked, ['-upw', 's3cret']), /Other 2/);
    assert.match(textOf(unlocked), /Other 3/);
  }
  if (QPDF) {
    const f = join(dir, 'locked.pdf');
    writeFileSync(f, locked);
    const out = execFileSync('qpdf', ['--show-encryption', '--password=s3cret', f], { encoding: 'utf8' });
    assert.match(out, /AESv3|AES-256|R = 6/i);
  }
  ok('protect (AES-256) → unlock round-trip');

  const opt = await pdf.optimizePdf(merged);
  assert.equal((await pdf.pdfInfo(opt)).pages, 8);
  const rebuilt = await pdf.pdfFromRenderedPages([{ jpg: Buffer.from(TINY_JPEG, 'base64'), w: 595, h: 842 }]);
  assert.equal((await pdf.pdfInfo(rebuilt)).pages, 1);
  ok('optimize + rebuild from rendered pages');

  // form flatten
  const fd = await PDFDocument.create();
  const fp = fd.addPage();
  const tf = fd.getForm().createTextField('name');
  tf.setText('Mohammed');
  tf.addToPage(fp, { x: 50, y: 700, width: 200, height: 24 });
  const flat = await pdf.flattenPdf(await fd.save());
  const ff = await PDFDocument.load(flat);
  assert.equal(ff.getForm().getFields().length, 0);
  ok('flatten form');

  console.log('data');
  const csv = 'Nom;Montant;Date\nAhmed;1250,50;01/12/2026\nSara | X;300;02/12/2026\n';
  assert.equal(guessDelimiter(csv), ';');
  const wbCsv = readBook('in.csv', utf8(csv));
  const json = JSON.parse(fromUtf8(convertBook('in.csv', wbCsv, 'json')[0].bytes));
  assert.equal(json[0].Nom, 'Ahmed');
  ok('CSV (;) → JSON');

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['RIB', 'Bénéficiaire', 'Montant', 'Date'],
      ['007780000123456789012345', 'Société A|B', 1250.5, new Date(2026, 11, 1)],
      ['011810000987654321098765', 'Café Atlas', 300, new Date(2026, 0, 15)],
    ]),
    'Virements',
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['x'], [1]]), 'Autre');
  const xlsxBytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  assert.equal(sniff(xlsxBytes), 'xlsx');
  const book = readBook('bordereau.xlsx', xlsxBytes);
  const unl = fromUtf8(convertBook('bordereau.xlsx', book, 'unl', { skipHeader: true, dateFormat: 'dmy' })[0].bytes);
  assert.equal(unl, '007780000123456789012345|Société A\\|B|1250.5|01/12/2026|\n011810000987654321098765|Café Atlas|300|15/01/2026|\n');
  const unlCp = convertBook('bordereau.xlsx', book, 'unl', { encoding: 'cp1252' })[0].bytes;
  assert.ok(unlCp.includes(0xe9), 'é encoded as one Windows-1252 byte');
  assert.equal(toUnl([['h'], ['a', 2]], { skipHeader: false, decimal: ',' }), 'h|\na|2|\n');
  const csvs = convertBook('bordereau.xlsx', book, 'csv', { sheet: 'all', delimiter: ';' });
  assert.deepEqual(
    csvs.map((c) => c.name),
    ['bordereau_Virements.csv', 'bordereau_Autre.csv'],
  );
  assert.match(fromUtf8(csvs[0].bytes), /Société A\|B;1250.5;01\/12\/2026/);
  const back = readBook('x.unl', utf8(unl));
  assert.equal(XLSX.utils.sheet_to_json<string[]>(back.Sheets.Sheet1, { header: 1 })[0][1], 'Société A|B');
  const jsonBook = readBook('x.json', utf8(JSON.stringify([{ a: 1, b: { c: 2 } }, { a: 3, tags: ['x'] }])));
  const x2 = convertBook('x.json', jsonBook, 'xlsx')[0];
  assert.equal(sniff(x2.bytes), 'xlsx');
  const md = fromUtf8(convertBook('x.json', jsonBook, 'md')[0].bytes);
  assert.match(md, /\| a \| b.c \| tags \|/);
  assert.equal(formatJson('{"b":1,"a":[1,2]}', 'sort'), '{\n  "a": [\n    1,\n    2\n  ],\n  "b": 1\n}');
  assert.throws(() => formatJson('{bad'), (e: { code?: string }) => e.code === 'badJson');
  ok('Excel → UNL / CSV / JSON / MD, UNL & JSON readers');

  console.log('text & docx');
  assert.equal(isRtlText('مرحبا بكم في التطبيق hello'), true);
  assert.match(markdownToHtml('# Titre\n\n**gras**'), /<h1>Titre<\/h1>[\s\S]*<strong>gras<\/strong>/);
  assert.match(markdownToHtml('# مرحبا بكم'), /dir="rtl"/);
  assert.equal(transformText('١٢٣ abc', 'latinDigits'), '123 abc');
  assert.equal(transformText('élève Café', 'noDiacritics'), 'eleve Cafe');
  assert.equal(transformText('hello world. bye', 'sentence'), 'Hello world. Bye');
  const docx = makeDocx(['Rapport mensuel', 'Deuxième paragraphe.']);
  assert.equal(sniff(docx), 'docx');
  assert.match(await docxToHtmlBody(docx), /<p>Rapport mensuel<\/p><p>Deuxième paragraphe.<\/p>/);
  assert.equal(await docxToText(docx), 'Rapport mensuel\n\nDeuxième paragraphe.');
  ok('markdown, RTL detection, text tools, Word (.docx)');

  console.log('archive');
  const z = zipFiles([
    { name: 'a.txt', bytes: utf8('hello') },
    { name: 'a.txt', bytes: utf8('again') },
    { name: 'p.pdf', bytes: p3 },
  ]);
  const uz = unzipFile(z);
  assert.deepEqual(
    uz.map((f) => f.name),
    ['a.txt', 'a (2).txt', 'p.pdf'],
  );
  assert.equal(fromUtf8(uz[1].bytes), 'again');
  const nested = unzipFile(zipSync({ 'dir/x.txt': strToU8('x'), '__MACOSX/._x': strToU8('junk'), '../evil.txt': strToU8('e') }));
  assert.deepEqual(nested.map((f) => f.name).sort(), ['dir_x.txt', 'evil.txt']);
  ok('zip / unzip (dedupe, flatten, zip-slip safe)');

  console.log('encrypted zip');
  const secretFiles = [
    { name: 'bordereau.csv', bytes: utf8('RIB;Montant\n0077;1250,50\n'.repeat(200)) },
    { name: 'scan.pdf', bytes: p3 },
    { name: 'Note مرحبا.txt', bytes: utf8('confidentiel') },
  ];
  for (const encryption of ['aes', 'zipcrypto'] as const) {
    const z = zipFiles(secretFiles, { password: 'Tgr@2026', encryption });
    assert.equal(isEncryptedZip(z), true);
    assert.throws(() => unzipFile(z), (e: { code?: string }) => e.code === 'needsPassword');
    assert.throws(() => unzipFile(z, 'nope'), (e: { code?: string }) => e.code === 'wrongPassword');
    const back = unzipFile(z, 'Tgr@2026');
    assert.deepEqual(back.map((f) => f.name), secretFiles.map((f) => f.name));
    back.forEach((f, i) => assert.deepEqual(f.bytes, secretFiles[i].bytes));
    if (has('python3') && hasPyzipper()) {
      const f = join(dir, `${encryption}.zip`);
      writeFileSync(f, z);
      const out = execFileSync('python3', ['-c', `import pyzipper,sys\nz=pyzipper.AESZipFile(sys.argv[1]); z.setpassword(b'Tgr@2026'); print(z.read('Note مرحبا.txt').decode()); print(len(z.read('scan.pdf')))`, f], { encoding: 'utf8' });
      assert.equal(out, `confidentiel\n${p3.length}\n`);
    }
    if (encryption === 'zipcrypto' && has('unzip')) {
      const f = join(dir, 'zc.zip');
      writeFileSync(f, z);
      assert.match(execFileSync('unzip', ['-P', 'Tgr@2026', '-p', f, 'bordereau.csv'], { encoding: 'utf8' }), /^RIB;Montant/);
    }
  }
  if (hasPyzipper()) {
    // An AES archive made by another tool opens in Morphly.
    const f = join(dir, 'py.zip');
    execFileSync('python3', ['-c', `import pyzipper,sys\nwith pyzipper.AESZipFile(sys.argv[1],'w',compression=pyzipper.ZIP_DEFLATED,encryption=pyzipper.WZ_AES) as z:\n  z.setpassword(b'pw'); z.writestr('a/b.txt', 'hello '*500)`, f]);
    const got = unzipFile(new Uint8Array(readFileSync(f)), 'pw');
    assert.equal(got[0].name, 'a_b.txt');
    assert.equal(fromUtf8(got[0].bytes), 'hello '.repeat(500));
  }
  ok(`password ZIP: AES-256 + ZipCrypto${hasPyzipper() ? ' (cross-checked with pyzipper/unzip)' : ''}`);

  console.log('rename');
  const fixed = new Date(2026, 11, 1, 9, 5);
  assert.deepEqual(renamePlan(['IMG_001.jpg', 'IMG_002.JPG', 'scan final.pdf'], { pattern: 'Facture_{n}_{date}', date: fixed }), [
    'Facture_1_2026-12-01.jpg',
    'Facture_2_2026-12-01.jpg',
    'Facture_3_2026-12-01.pdf',
  ]);
  assert.deepEqual(renamePlan(['a b.pdf', 'a b.pdf'], { pattern: '{name}', spaces: '_', case: 'upper' }), ['A_B.PDF', 'A_B (2).PDF']);
  assert.deepEqual(renamePlan(Array(12).fill('x.png'), { pattern: 'p{n}', start: 1 }).slice(0, 2), ['p01.png', 'p02.png']);
  assert.deepEqual(renamePlan(['Rapport-v1.docx'], { pattern: '{name}', find: '-v1', replace: '' }), ['Rapport.docx']);
  ok('batch rename (tokens, numbering, case, spaces, duplicates)');

  console.log('ocr output');
  const L = (text: string, left: number, top: number, right: number, bottom: number, block: number) => ({ text, left, top, right, bottom, block });
  const page: OcrPage = {
    width: 1000,
    height: 1414,
    lines: [
      L('ATTESTATION DE PAIEMENT', 200, 80, 800, 140, 0),
      L('Le trésorier certifie que la somme a été versée au profit de la société concer-', 80, 200, 920, 230, 1),
      L('née conformément au bordereau.', 80, 235, 500, 265, 1),
      L('- premier point', 80, 300, 400, 330, 2),
      L('- second point', 80, 335, 400, 365, 2),
      L('RIB', 80, 420, 200, 450, 3),
      L('Montant', 600, 420, 760, 450, 4),
      L('007780000123456789012345', 80, 470, 520, 500, 3),
      L('1 250,50', 600, 470, 720, 500, 4),
      L('011810000987654321098765', 80, 520, 520, 550, 3),
      L('300', 600, 520, 660, 550, 4),
    ],
  };
  const txt = ocrToText([page]);
  assert.match(txt, /^ATTESTATION DE PAIEMENT\n\nLe trésorier certifie .* société concernée conformément au bordereau\.\n\n- premier point\n\n- second point/);
  const dx = ocrToDocx([page, page], 'Attestation');
  assert.match(await docxToText(dx), /ATTESTATION DE PAIEMENT[\s\S]*société concernée[\s\S]*ATTESTATION DE PAIEMENT/);
  assert.match(await docxToHtmlBody(dx), /<h1>ATTESTATION DE PAIEMENT<\/h1>/);
  const table = tableFromPage(page);
  assert.deepEqual(table.slice(-3), [
    ['RIB', 'Montant'],
    ['007780000123456789012345', 1250.5],
    ['011810000987654321098765', 300],
  ]);
  const split = tableFromPage({
    width: 1000,
    height: 1000,
    lines: [
      { text: 'Papier A4 1 250,50', left: 80, top: 100, right: 720, bottom: 130, block: 0, words: [ { text: 'Papier', left: 80, right: 180 }, { text: 'A4', left: 190, right: 230 }, { text: '1', left: 600, right: 615 }, { text: '250,50', left: 625, right: 720 } ] },
      { text: 'Toner 300,00', left: 80, top: 150, right: 700, bottom: 180, block: 0, words: [ { text: 'Toner', left: 80, right: 170 }, { text: '300,00', left: 600, right: 700 } ] },
    ],
  });
  assert.deepEqual(split, [['Papier A4', 1250.5], ['Toner', 300]]);
  assert.equal(cellValue('1.250.000'), 1250000);
  assert.equal(cellValue('1,250.50'), 1250.5);
  assert.equal(cellValue('0612'), '0612');
  const xb = XLSX.read(ocrToXlsx([page]), { type: 'array' });
  assert.equal(xb.Sheets['Page 1'].B9?.v ?? XLSX.utils.sheet_to_json<unknown[]>(xb.Sheets['Page 1'], { header: 1 }).slice(-2)[0][1], 1250.5);
  // Searchable PDF: invisible text lands on the page, findable by text extraction.
  const scanPdf = await pdf.imagesToPdf([{ bytes: Buffer.from(TINY_JPEG, 'base64'), type: 'jpg' }], { pageSize: 'a4' });
  const searchable = await pdf.addTextLayer(scanPdf, [page]);
  if (POPPLER) {
    const t = textOf(searchable);
    assert.match(t, /ATTESTATION DE PAIEMENT/);
    assert.match(t, /1 250,50/);
  }
  const rotatedSearch = await pdf.addTextLayer(await pdf.rotatePdf(scanPdf, 90), [{ ...page, width: 1414, height: 1000 }]);
  if (POPPLER) assert.match(textOf(rotatedSearch), /ATTESTATION/);
  ok('OCR → text, Word (headings, hyphen joins, page breaks), Excel table, searchable PDF layer');

  console.log('qr');
  const m = qrMatrix('WIFI:T:WPA;S:Maison;P:1234;;');
  assert.equal(m.length, m[0].length);
  const qp = qrPng(m, { scale: 8 });
  assert.deepEqual(imageSize(qp), { w: (m.length + 8) * 8, h: (m.length + 8) * 8 });
  assert.match(qrSvg(m), /^<svg[\s\S]*<path d="M/);
  assert.equal(qrPayload('wifi', { ssid: 'My;Net', password: 'p@ss', security: 'WPA' }), 'WIFI:T:WPA;S:My\\;Net;P:p@ss;;');
  assert.deepEqual(parseScanned('WIFI:T:WPA;S:My\\;Net;P:p@ss;;').fields, { ssid: 'My;Net', password: 'p@ss', security: 'WPA' });
  assert.equal(qrPayload('url', { url: 'nihilist91.github.io' }), 'https://nihilist91.github.io');
  assert.equal(parseScanned('https://tgr.gov.ma').kind, 'url');
  if (has('zbarimg')) {
    const f = join(dir, 'qr.png');
    writeFileSync(f, qrPng(qrMatrix('مرحبا Morphly')));
    assert.match(execFileSync('zbarimg', ['-q', f], { encoding: 'utf8' }), /مرحبا Morphly/);
  }
  ok('QR matrix, PNG, SVG, payloads, scanner parsing');
  assert.equal(jpegOrientation(Buffer.from(ROTATED_JPEG, 'base64')), 6);
  assert.equal(jpegOrientation(Buffer.from(TINY_JPEG, 'base64')), 1);
  assert.deepEqual(imageSize(Buffer.from(ROTATED_JPEG, 'base64')), { w: 4, h: 2 });
  ok('JPEG EXIF orientation + size sniffing');

  console.log('words');
  assert.equal(frInt(80), 'quatre-vingts');
  assert.equal(frInt(81), 'quatre-vingt-un');
  assert.equal(frInt(71), 'soixante et onze');
  assert.equal(frInt(91), 'quatre-vingt-onze');
  assert.equal(frInt(200), 'deux cents');
  assert.equal(frInt(201), 'deux cent un');
  assert.equal(frInt(80000), 'quatre-vingt mille');
  assert.equal(frInt(200000), 'deux cent mille');
  assert.equal(frInt(1000), 'mille');
  assert.equal(frInt(21000), 'vingt et un mille');
  assert.equal(frInt(2_000_000), 'deux millions');
  assert.equal(frInt(1_200_300), 'un million deux cent mille trois cents');
  assert.equal(amountInWords(1250.5, 'fr'), 'mille deux cent cinquante dirhams et cinquante centimes');
  assert.equal(amountInWords(1, 'fr'), 'un dirham');
  assert.equal(amountInWords(3_000_000, 'fr'), 'trois millions de dirhams');
  assert.equal(amountInWords(0.01, 'fr'), 'zéro dirham et un centime');
  assert.equal(amountInWords(1250.5, 'fr', 'MAD', { cheque: true }), 'MILLE DEUX CENT CINQUANTE DIRHAMS ET CINQUANTE CENTIMES');
  assert.equal(enInt(1_234_567), 'one million two hundred thirty-four thousand five hundred sixty-seven');
  assert.equal(amountInWords(21.05, 'en', 'USD'), 'twenty-one dollars and five cents');
  assert.equal(arInt(21), 'واحد وعشرون');
  assert.equal(arInt(1250), 'ألف ومائتان وخمسون');
  assert.equal(arInt(3000), 'ثلاثة آلاف');
  assert.equal(arInt(15000), 'خمسة عشر ألفا');
  assert.equal(arInt(2_000_000), 'مليونان');
  assert.equal(amountInWords(1, 'ar'), 'درهم واحد');
  assert.equal(amountInWords(2, 'ar'), 'درهمان');
  assert.equal(amountInWords(5, 'ar'), 'خمسة دراهم');
  assert.equal(amountInWords(25, 'ar'), 'خمسة وعشرون درهما');
  assert.equal(amountInWords(200, 'ar'), 'مائتا درهم');
  assert.equal(amountInWords(1250.5, 'ar'), 'ألف ومائتان وخمسون درهما وخمسون سنتيما');
  assert.equal(amountInWords(100, 'ar', 'MAD', { cheque: true }), 'فقط مائة درهم لا غير');
  assert.equal(parseAmount('1 250,50'), 1250.5);
  assert.equal(parseAmount('1,250.50'), 1250.5);
  assert.equal(parseAmount('١٢٥٠٫٥'), 1250.5);
  assert.equal(parseAmount('abc'), null);
  ok('amounts in words FR / AR / EN + parsing');

  console.log('links');
  const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';
  assert.equal(resolveLink(`https://drive.google.com/file/d/${ID}/view?usp=sharing`).url, `https://drive.usercontent.google.com/download?id=${ID}&export=download&confirm=t`);
  assert.equal(resolveLink(`https://drive.google.com/open?id=${ID}`).provider, 'gdrive');
  assert.equal(resolveLink(`Voici le bordereau: https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0 merci`).url, `https://docs.google.com/spreadsheets/d/${ID}/export?format=xlsx`);
  assert.equal(resolveLink(`https://docs.google.com/document/d/${ID}/edit`, 'docx').url, `https://docs.google.com/document/d/${ID}/export?format=docx`);
  assert.equal(resolveLink(`https://docs.google.com/presentation/d/${ID}/edit`).nameHint, 'google_presentation.pdf');
  assert.throws(() => resolveLink(`https://drive.google.com/drive/folders/${ID}`), (e: { code?: string }) => e.code === 'folderLink');
  assert.equal(resolveLink('https://www.dropbox.com/scl/fi/abc/rapport.pdf?rlkey=xyz&dl=0').url, 'https://www.dropbox.com/scl/fi/abc/rapport.pdf?rlkey=xyz&dl=1');
  assert.equal(resolveLink('https://www.dropbox.com/s/abc/photo.jpg').url, 'https://www.dropbox.com/s/abc/photo.jpg?dl=1');
  assert.equal(resolveLink('https://1drv.ms/b/s!AkxYz').url, 'https://api.onedrive.com/v1.0/shares/u!aHR0cHM6Ly8xZHJ2Lm1zL2IvcyFBa3hZeg/root/content');
  assert.equal(resolveLink('https://tgr-my.sharepoint.com/:b:/g/personal/x/EaBc?e=1').url, 'https://tgr-my.sharepoint.com/:b:/g/personal/x/EaBc?e=1&download=1');
  assert.equal(resolveLink('https://github.com/nihilist91/morphly/blob/main/README.md').url, 'https://raw.githubusercontent.com/nihilist91/morphly/main/README.md');
  assert.equal(resolveLink('example.com/files/Note%20de%20service.pdf').nameHint, 'Note de service.pdf');
  assert.equal(extractUrl('(see https://tgr.gov.ma/doc.pdf).'), 'https://tgr.gov.ma/doc.pdf');
  assert.throws(() => resolveLink('just words'), (e: { code?: string }) => e.code === 'badLink');
  assert.equal(looksLikeHtml(utf8('  <!DOCTYPE html><html>')), true);
  assert.equal(looksLikeHtml(utf8('%PDF-1.7')), false);
  ok('cloud links: Drive, Docs/Sheets/Slides export, Dropbox, OneDrive, SharePoint, GitHub');

  console.log('units');
  assert.equal(fmtNum(convertUnit('temperature', 100, 'c', 'f')), '212');
  assert.equal(fmtNum(convertUnit('length', 1, 'mi', 'km')), '1.609344');
  assert.equal(fmtNum(convertUnit('data', 1, 'gb', 'mb')), '1024');
  ok('unit conversions');

  console.log('catalog');
  const ids = new Set<string>();
  for (const t of TOOLS) {
    assert.ok(!ids.has(t.id), `duplicate tool id ${t.id}`);
    ids.add(t.id);
  }
  assert.ok(toolsFor('scan.pdf').some((t) => t.id === 'pdf-compress'));
  assert.ok(toolsFor('photo.heic').some((t) => t.id === 'img-convert'));
  assert.ok(toolsFor('bordereau.xlsx').some((t) => t.id === 'sheet-unl'));
  assert.ok(chainTargets('pdf').some((t) => t.id === 'pdf-protect'));
  ok(`${TOOLS.length} tools, unique ids, file-type routing`);

  console.log('i18n');
  const keys = new Set(Object.keys(en));
  const need = new Set<string>();
  for (const t of TOOLS) {
    need.add(`tool.${t.id}`);
    need.add(`tool.${t.id}.d`);
    for (const f of t.options ?? []) {
      need.add(f.l);
      if (f.hint) need.add(f.hint);
      if (f.t === 'select') for (const ch of f.c) if (/^(opt|hint)\./.test(ch.l)) need.add(ch.l);
    }
  }
  const missing = [...need].filter((k) => !keys.has(k));
  assert.deepEqual(missing, [], `missing en keys: ${missing.join(', ')}`);
  for (const [name, d] of [['fr', fr], ['ar', ar]] as const) {
    const extra = Object.keys(d).filter((k) => !keys.has(k));
    const lacking = [...keys].filter((k) => !(k in d) || !(d as Record<string, string>)[k]);
    assert.deepEqual([extra, lacking], [[], []], `${name} out of sync`);
    for (const k of keys) {
      const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
      assert.equal(ph((d as Record<string, string>)[k]), ph((en as Record<string, string>)[k]), `${name}:${k} placeholders differ`);
    }
  }
  ok(`${keys.size} strings × 3 languages, placeholders consistent`);

  console.log(`\n${passed} groups passed${POPPLER ? '' : ' (poppler checks skipped)'}`);
}

/** Smallest valid .docx: [Content_Types].xml + _rels + word/document.xml */
function makeDocx(paragraphs: string[]) {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body>${paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`;
  return zipSync({
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    'word/document.xml': strToU8(doc),
  });
}

// 8×8 light-grey JPEG
const TINY_JPEG =
  '/9j/4AAQSkZJRgABAQAAAAAAAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8ASH//2Q==';

// 4×2 JPEG with EXIF Orientation = 6 (rotate 90° CW on display)
const ROTATED_JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/2wBDARweHigjKE4rK06kbl1upKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKT/wAARCAACAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwChRRRXGfSH/9k=';

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
