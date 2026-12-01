// Tool catalog: pure metadata (no React Native) — drives the home grid, search, "open any file",
// the generic runner's option forms, chaining ("continue with…") and recipes.
import { extOf, kindOf, type Kind } from '../engine/bytes';

export type Category = 'pdf' | 'image' | 'data' | 'docs' | 'archive' | 'utils';
export const CATEGORIES: Category[] = ['pdf', 'image', 'data', 'docs', 'archive', 'utils'];

export type Source = 'files' | 'gallery' | 'camera';

/** `l` is an i18n key (or a raw label like "A4" — the translator falls back to the text itself). */
export interface Choice {
  v: string;
  l: string;
}
interface FieldBase {
  k: string;
  l: string;
  /** Show only when another option has one of these values. */
  when?: [string, string[]];
  hint?: string;
}
export type Field =
  | (FieldBase & { t: 'select'; d: string; c: Choice[] })
  | (FieldBase & { t: 'text' | 'password' | 'ranges' | 'multiline'; d: string; ph?: string })
  | (FieldBase & { t: 'number'; d: string; ph?: string; min?: number; max?: number })
  | (FieldBase & { t: 'toggle'; d: boolean });

export type OptValues = Record<string, string | boolean>;

export interface ToolDef {
  id: string;
  cat: Category;
  icon: string;
  /** Accepted extensions, '*' for any file. */
  accepts: string[] | '*';
  min: number;
  max?: number;
  sources?: Source[];
  /** What comes out — used to suggest the next tool in a chain. */
  out: Kind | 'same' | 'none';
  options?: Field[];
  /** Custom screen instead of the generic runner (not usable in recipes). */
  screen?: string;
  keywords?: string;
  badge?: 'popular' | 'new' | 'pro';
  /** Inputs can be re-ordered (order matters: merge, images → PDF). */
  ordered?: boolean;
}

const IMG = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'gif', 'bmp'];
const SHEET = ['xlsx', 'xls', 'xlsm', 'ods', 'csv', 'tsv', 'unl', 'json'];
const TEXT = ['txt', 'md', 'markdown', 'html', 'htm', 'json', 'csv', 'log', 'xml'];

const pagesField = (d = 'all'): Field => ({ k: 'pages', t: 'ranges', l: 'opt.pages', d, ph: '1-3, 5, 8-' });
const encodingField: Field = {
  k: 'encoding',
  t: 'select',
  l: 'opt.encoding',
  d: 'utf8',
  c: [
    { v: 'utf8', l: 'UTF-8' },
    { v: 'cp1252', l: 'Windows-1252 / Latin-1' },
  ],
};
const sheetField: Field = {
  k: 'sheet',
  t: 'select',
  l: 'opt.sheet',
  d: 'first',
  c: [
    { v: 'first', l: 'opt.sheet.first' },
    { v: 'all', l: 'opt.sheet.all' },
  ],
};

export const TOOLS: ToolDef[] = [
  // ───────────── PDF ─────────────
  { id: 'pdf-merge', cat: 'pdf', icon: 'git-merge-outline', accepts: ['pdf'], min: 2, out: 'pdf', ordered: true, badge: 'popular', keywords: 'combine join fusionner دمج' },
  {
    id: 'pdf-split',
    cat: 'pdf',
    icon: 'cut-outline',
    accepts: ['pdf'],
    min: 1,
    max: 1,
    out: 'pdf',
    badge: 'popular',
    keywords: 'separate diviser découper تقسيم',
    options: [
      {
        k: 'mode',
        t: 'select',
        l: 'opt.splitMode',
        d: 'ranges',
        c: [
          { v: 'ranges', l: 'opt.split.ranges' },
          { v: 'each', l: 'opt.split.each' },
          { v: 'every', l: 'opt.split.every' },
        ],
      },
      { k: 'ranges', t: 'ranges', l: 'opt.ranges', d: '1-2, 3-', ph: '1-3, 4-6, 7-', when: ['mode', ['ranges']], hint: 'hint.ranges' },
      { k: 'every', t: 'number', l: 'opt.everyN', d: '2', min: 1, when: ['mode', ['every']] },
    ],
  },
  { id: 'pdf-extract', cat: 'pdf', icon: 'documents-outline', accepts: ['pdf'], min: 1, max: 1, out: 'pdf', keywords: 'select pages extraire استخراج', options: [{ ...pagesField('1'), hint: 'hint.ranges' }] },
  { id: 'pdf-remove', cat: 'pdf', icon: 'trash-outline', accepts: ['pdf'], min: 1, max: 1, out: 'pdf', keywords: 'delete pages supprimer حذف', options: [{ ...pagesField('1'), hint: 'hint.ranges' }] },
  { id: 'pdf-organize', cat: 'pdf', icon: 'grid-outline', accepts: ['pdf'], min: 1, max: 1, out: 'pdf', screen: '/organize', badge: 'popular', keywords: 'reorder sort pages thumbnails organiser ترتيب' },
  {
    id: 'pdf-rotate',
    cat: 'pdf',
    icon: 'refresh-outline',
    accepts: ['pdf'],
    min: 1,
    out: 'pdf',
    keywords: 'turn pivoter تدوير',
    options: [
      {
        k: 'angle',
        t: 'select',
        l: 'opt.angle',
        d: '90',
        c: [
          { v: '90', l: '90° ↻' },
          { v: '180', l: '180°' },
          { v: '270', l: '90° ↺' },
        ],
      },
      pagesField(),
    ],
  },
  {
    id: 'pdf-compress',
    cat: 'pdf',
    icon: 'contract-outline',
    accepts: ['pdf'],
    min: 1,
    out: 'pdf',
    badge: 'popular',
    keywords: 'reduce size smaller shrink compresser réduire ضغط',
    options: [
      {
        k: 'level',
        t: 'select',
        l: 'opt.level',
        d: 'strong',
        c: [
          { v: 'lossless', l: 'opt.level.lossless' },
          { v: 'strong', l: 'opt.level.strong' },
          { v: 'extreme', l: 'opt.level.extreme' },
        ],
        hint: 'hint.compress',
      },
    ],
  },
  {
    id: 'pdf-to-img',
    cat: 'pdf',
    icon: 'images-outline',
    accepts: ['pdf'],
    min: 1,
    max: 1,
    out: 'image',
    badge: 'popular',
    keywords: 'jpg png convert export pages image صور',
    options: [
      {
        k: 'res',
        t: 'select',
        l: 'opt.resolution',
        d: '2000',
        c: [
          { v: '1200', l: 'opt.res.screen' },
          { v: '2000', l: 'opt.res.print' },
          { v: '3200', l: 'opt.res.max' },
        ],
      },
      {
        k: 'format',
        t: 'select',
        l: 'opt.format',
        d: 'jpg',
        c: [
          { v: 'jpg', l: 'JPG' },
          { v: 'png', l: 'PNG' },
        ],
      },
      pagesField(),
      { k: 'zip', t: 'toggle', l: 'opt.zipResult', d: false },
    ],
  },
  {
    id: 'img-to-pdf',
    cat: 'pdf',
    icon: 'document-attach-outline',
    accepts: IMG,
    min: 1,
    sources: ['gallery', 'camera', 'files'],
    out: 'pdf',
    ordered: true,
    badge: 'popular',
    keywords: 'jpg png photo to pdf convertir صورة',
    options: [
      {
        k: 'pageSize',
        t: 'select',
        l: 'opt.pageSize',
        d: 'a4',
        c: [
          { v: 'a4', l: 'A4' },
          { v: 'letter', l: 'Letter' },
          { v: 'a5', l: 'A5' },
          { v: 'fit', l: 'opt.fitImage' },
        ],
      },
      {
        k: 'orientation',
        t: 'select',
        l: 'opt.orientation',
        d: 'auto',
        c: [
          { v: 'auto', l: 'opt.auto' },
          { v: 'portrait', l: 'opt.portrait' },
          { v: 'landscape', l: 'opt.landscape' },
        ],
        when: ['pageSize', ['a4', 'letter', 'a5']],
      },
      {
        k: 'margin',
        t: 'select',
        l: 'opt.margin',
        d: '0',
        c: [
          { v: '0', l: 'opt.none' },
          { v: '18', l: 'opt.small' },
          { v: '40', l: 'opt.big' },
        ],
      },
      { k: 'shrink', t: 'toggle', l: 'opt.shrinkPhotos', d: true },
    ],
  },
  {
    id: 'scan-pdf',
    cat: 'pdf',
    icon: 'scan-outline',
    accepts: IMG,
    min: 1,
    sources: ['camera', 'gallery'],
    out: 'pdf',
    ordered: true,
    badge: 'new',
    keywords: 'scanner camera document photo numériser مسح',
    options: [
      {
        k: 'look',
        t: 'select',
        l: 'opt.scanLook',
        d: 'doc',
        c: [
          { v: 'doc', l: 'opt.scan.doc' },
          { v: 'photo', l: 'opt.scan.photo' },
        ],
      },
    ],
  },
  { id: 'doc-scan', cat: 'pdf', icon: 'scan-circle-outline', accepts: [], min: 0, out: 'pdf', screen: '/scan-doc', badge: 'new', keywords: 'smart scan scanner edge crop perspective document camscanner numériser recadrer مسح ضوئي' },
  { id: 'ocr-pdf', cat: 'pdf', icon: 'search-outline', accepts: ['pdf', ...IMG], min: 1, sources: ['files', 'gallery', 'camera'], out: 'pdf', ordered: true, badge: 'new', keywords: 'ocr searchable text recognition reconnaissance texte قابل للبحث' },
  { id: 'pdf-word', cat: 'pdf', icon: 'document-text-outline', accepts: ['pdf', ...IMG], min: 1, sources: ['files', 'gallery', 'camera'], out: 'doc', ordered: true, badge: 'new', keywords: 'pdf to word docx editable ocr convertir modifiable وورد' },
  {
    id: 'pdf-excel',
    cat: 'pdf',
    icon: 'grid-outline',
    accepts: ['pdf', ...IMG],
    min: 1,
    sources: ['files', 'gallery', 'camera'],
    out: 'sheet',
    ordered: true,
    badge: 'new',
    keywords: 'pdf to excel xlsx table tableau ocr bordereau جدول',
    options: [
      {
        k: 'sheets',
        t: 'select',
        l: 'opt.sheets',
        d: 'page',
        c: [
          { v: 'page', l: 'opt.sheetPerPage' },
          { v: 'one', l: 'opt.oneSheet' },
        ],
        hint: 'hint.ocrTable',
      },
    ],
  },
  {
    id: 'pdf-watermark',
    cat: 'pdf',
    icon: 'water-outline',
    accepts: ['pdf'],
    min: 1,
    out: 'pdf',
    keywords: 'stamp confidential copie tampon filigrane علامة',
    options: [
      {
        k: 'preset',
        t: 'select',
        l: 'opt.stamp',
        d: 'CONFIDENTIEL',
        c: [
          { v: 'CONFIDENTIEL', l: 'CONFIDENTIEL' },
          { v: 'COPIE', l: 'COPIE' },
          { v: 'PAYÉ', l: 'PAYÉ' },
          { v: 'ANNULÉ', l: 'ANNULÉ' },
          { v: 'DRAFT', l: 'DRAFT' },
          { v: 'custom', l: 'opt.custom' },
        ],
      },
      { k: 'text', t: 'text', l: 'opt.text', d: '', ph: 'COPIE CONFORME', when: ['preset', ['custom']], hint: 'hint.latinOnly' },
      {
        k: 'layout',
        t: 'select',
        l: 'opt.layout',
        d: 'center',
        c: [
          { v: 'center', l: 'opt.diagonal' },
          { v: 'tile', l: 'opt.tile' },
        ],
      },
      {
        k: 'color',
        t: 'select',
        l: 'opt.color',
        d: '#d33a3a',
        c: [
          { v: '#d33a3a', l: 'opt.red' },
          { v: '#1f4fd1', l: 'opt.blue' },
          { v: '#707070', l: 'opt.grey' },
          { v: '#11804f', l: 'opt.green' },
        ],
      },
      {
        k: 'opacity',
        t: 'select',
        l: 'opt.opacity',
        d: '0.2',
        c: [
          { v: '0.12', l: 'opt.light' },
          { v: '0.2', l: 'opt.medium' },
          { v: '0.4', l: 'opt.strong' },
        ],
      },
      pagesField(),
    ],
  },
  {
    id: 'pdf-numbers',
    cat: 'pdf',
    icon: 'list-outline',
    accepts: ['pdf'],
    min: 1,
    out: 'pdf',
    keywords: 'page numbers paginate numéroter ترقيم',
    options: [
      {
        k: 'position',
        t: 'select',
        l: 'opt.position',
        d: 'bc',
        c: [
          { v: 'bc', l: 'opt.pos.bc' },
          { v: 'br', l: 'opt.pos.br' },
          { v: 'bl', l: 'opt.pos.bl' },
          { v: 'tc', l: 'opt.pos.tc' },
          { v: 'tr', l: 'opt.pos.tr' },
        ],
      },
      {
        k: 'format',
        t: 'select',
        l: 'opt.format',
        d: '{n}',
        c: [
          { v: '{n}', l: '1' },
          { v: '{n} / {total}', l: '1 / 9' },
          { v: 'Page {n}', l: 'Page 1' },
          { v: 'Page {n} sur {total}', l: 'Page 1 sur 9' },
          { v: '- {n} -', l: '- 1 -' },
        ],
      },
      { k: 'start', t: 'number', l: 'opt.startAt', d: '1', min: 0 },
      { k: 'skipFirst', t: 'toggle', l: 'opt.skipCover', d: false },
    ],
  },
  { id: 'pdf-sign', cat: 'pdf', icon: 'create-outline', accepts: ['pdf'], min: 1, max: 1, out: 'pdf', screen: '/sign', badge: 'popular', keywords: 'signature sign signer توقيع' },
  {
    id: 'pdf-protect',
    cat: 'pdf',
    icon: 'lock-closed-outline',
    accepts: ['pdf'],
    min: 1,
    out: 'pdf',
    keywords: 'password encrypt mot de passe chiffrer كلمة السر',
    options: [
      { k: 'password', t: 'password', l: 'opt.password', d: '' },
      { k: 'allowPrint', t: 'toggle', l: 'opt.allowPrint', d: true },
      { k: 'allowCopy', t: 'toggle', l: 'opt.allowCopy', d: false },
    ],
  },
  { id: 'pdf-unlock', cat: 'pdf', icon: 'lock-open-outline', accepts: ['pdf'], min: 1, max: 1, out: 'pdf', keywords: 'remove password decrypt déverrouiller فتح', options: [{ k: 'password', t: 'password', l: 'opt.currentPassword', d: '' }] },
  { id: 'pdf-nup', cat: 'pdf', icon: 'apps-outline', accepts: ['pdf'], min: 1, max: 1, out: 'pdf', badge: 'new', keywords: 'n-up pages per sheet print imposition', options: [{ k: 'per', t: 'select', l: 'opt.perSheet', d: '2', c: [{ v: '2', l: '2' }, { v: '4', l: '4' }] }] },
  { id: 'pdf-duplex', cat: 'pdf', icon: 'swap-vertical-outline', accepts: ['pdf'], min: 2, max: 2, out: 'pdf', ordered: true, badge: 'new', keywords: 'recto verso double sided scan interleave collate', options: [{ k: 'reverse', t: 'toggle', l: 'opt.backsReversed', d: true, hint: 'hint.duplex' }] },
  { id: 'pdf-reverse', cat: 'pdf', icon: 'repeat-outline', accepts: ['pdf'], min: 1, out: 'pdf', keywords: 'reverse order inverser عكس' },
  {
    id: 'pdf-meta',
    cat: 'pdf',
    icon: 'pricetags-outline',
    accepts: ['pdf'],
    min: 1,
    max: 1,
    out: 'pdf',
    keywords: 'metadata title author properties',
    options: [
      { k: 'title', t: 'text', l: 'opt.title', d: '' },
      { k: 'author', t: 'text', l: 'opt.author', d: '' },
      { k: 'subject', t: 'text', l: 'opt.subject', d: '' },
      { k: 'keywords', t: 'text', l: 'opt.keywords', d: '' },
      { k: 'clear', t: 'toggle', l: 'opt.clearOthers', d: false },
    ],
  },
  { id: 'pdf-flatten', cat: 'pdf', icon: 'layers-outline', accepts: ['pdf'], min: 1, out: 'pdf', keywords: 'form fields flatten aplatir' },

  // ───────────── IMAGES ─────────────
  {
    id: 'img-convert',
    cat: 'image',
    icon: 'swap-horizontal-outline',
    accepts: IMG,
    min: 1,
    sources: ['gallery', 'files'],
    out: 'image',
    badge: 'popular',
    keywords: 'heic jpg png webp convert format تحويل',
    options: [
      {
        k: 'to',
        t: 'select',
        l: 'opt.to',
        d: 'jpg',
        c: [
          { v: 'jpg', l: 'JPG' },
          { v: 'png', l: 'PNG' },
          { v: 'webp', l: 'WEBP' },
        ],
      },
      {
        k: 'quality',
        t: 'select',
        l: 'opt.quality',
        d: '0.9',
        c: [
          { v: '0.95', l: 'opt.q.max' },
          { v: '0.9', l: 'opt.q.high' },
          { v: '0.75', l: 'opt.q.good' },
        ],
        when: ['to', ['jpg', 'webp']],
      },
    ],
  },
  {
    id: 'img-compress',
    cat: 'image',
    icon: 'contract-outline',
    accepts: IMG,
    min: 1,
    sources: ['gallery', 'files'],
    out: 'image',
    badge: 'popular',
    keywords: 'reduce size smaller whatsapp email compresser ضغط',
    options: [
      {
        k: 'quality',
        t: 'select',
        l: 'opt.quality',
        d: '0.7',
        c: [
          { v: '0.85', l: 'opt.q.light' },
          { v: '0.7', l: 'opt.q.balanced' },
          { v: '0.5', l: 'opt.q.small' },
        ],
      },
      {
        k: 'maxSide',
        t: 'select',
        l: 'opt.maxSide',
        d: '1920',
        c: [
          { v: '0', l: 'opt.keepSize' },
          { v: '2560', l: '2560 px' },
          { v: '1920', l: '1920 px' },
          { v: '1280', l: '1280 px' },
        ],
      },
      {
        k: 'to',
        t: 'select',
        l: 'opt.to',
        d: 'jpg',
        c: [
          { v: 'jpg', l: 'JPG' },
          { v: 'webp', l: 'WEBP' },
        ],
      },
    ],
  },
  {
    id: 'img-resize',
    cat: 'image',
    icon: 'resize-outline',
    accepts: IMG,
    min: 1,
    sources: ['gallery', 'files'],
    out: 'image',
    keywords: 'resize scale dimensions redimensionner passport photo تغيير الحجم',
    options: [
      {
        k: 'mode',
        t: 'select',
        l: 'opt.resizeMode',
        d: 'percent',
        c: [
          { v: 'percent', l: 'opt.byPercent' },
          { v: 'width', l: 'opt.byWidth' },
          { v: 'exact', l: 'opt.exactSize' },
          { v: 'passport', l: 'opt.passport' },
        ],
      },
      { k: 'percent', t: 'number', l: 'opt.percent', d: '50', min: 1, max: 400, when: ['mode', ['percent']] },
      { k: 'width', t: 'number', l: 'opt.widthPx', d: '1080', min: 1, when: ['mode', ['width', 'exact']] },
      { k: 'height', t: 'number', l: 'opt.heightPx', d: '1080', min: 1, when: ['mode', ['exact']] },
    ],
  },
  {
    id: 'img-crop',
    cat: 'image',
    icon: 'crop-outline',
    accepts: IMG,
    min: 1,
    sources: ['gallery', 'files'],
    out: 'image',
    keywords: 'crop square aspect recadrer قص',
    options: [
      {
        k: 'aspect',
        t: 'select',
        l: 'opt.aspect',
        d: '1:1',
        c: [
          { v: '1:1', l: '1:1' },
          { v: '4:5', l: '4:5' },
          { v: '3:4', l: '3:4' },
          { v: '4:3', l: '4:3' },
          { v: '16:9', l: '16:9' },
          { v: '9:16', l: '9:16' },
          { v: 'a4', l: 'A4' },
        ],
        hint: 'hint.centerCrop',
      },
    ],
  },
  {
    id: 'img-rotate',
    cat: 'image',
    icon: 'sync-outline',
    accepts: IMG,
    min: 1,
    sources: ['gallery', 'files'],
    out: 'image',
    keywords: 'rotate flip mirror pivoter miroir تدوير',
    options: [
      {
        k: 'rotate',
        t: 'select',
        l: 'opt.angle',
        d: '90',
        c: [
          { v: '0', l: 'opt.none' },
          { v: '90', l: '90° ↻' },
          { v: '180', l: '180°' },
          { v: '270', l: '90° ↺' },
        ],
      },
      {
        k: 'flip',
        t: 'select',
        l: 'opt.flip',
        d: 'none',
        c: [
          { v: 'none', l: 'opt.none' },
          { v: 'horizontal', l: 'opt.mirror' },
          { v: 'vertical', l: 'opt.upsideDown' },
        ],
      },
    ],
  },
  { id: 'img-strip', cat: 'image', icon: 'eye-off-outline', accepts: IMG, min: 1, sources: ['gallery', 'files'], out: 'image', badge: 'new', keywords: 'exif gps location metadata privacy supprimer localisation خصوصية' },

  // ───────────── DATA ─────────────
  {
    id: 'sheet-convert',
    cat: 'data',
    icon: 'grid-outline',
    accepts: SHEET,
    min: 1,
    out: 'sheet',
    badge: 'popular',
    keywords: 'excel xlsx csv json ods convert tableur',
    options: [
      {
        k: 'to',
        t: 'select',
        l: 'opt.to',
        d: 'csv',
        c: [
          { v: 'xlsx', l: 'Excel (.xlsx)' },
          { v: 'csv', l: 'CSV' },
          { v: 'json', l: 'JSON' },
          { v: 'html', l: 'HTML' },
          { v: 'md', l: 'Markdown' },
          { v: 'ods', l: 'ODS' },
          { v: 'tsv', l: 'TSV' },
        ],
      },
      sheetField,
      {
        k: 'delimiter',
        t: 'select',
        l: 'opt.delimiter',
        d: ';',
        c: [
          { v: ';', l: '; (Excel FR)' },
          { v: ',', l: ', (Excel EN)' },
        ],
        when: ['to', ['csv']],
      },
      { ...encodingField, when: ['to', ['csv']] },
    ],
  },
  {
    id: 'sheet-unl',
    cat: 'data',
    icon: 'barcode-outline',
    accepts: SHEET,
    min: 1,
    out: 'text',
    badge: 'pro',
    keywords: 'unl informix pipe tgr bordereau virement',
    options: [
      { k: 'skipHeader', t: 'toggle', l: 'opt.skipHeader', d: true },
      {
        k: 'dateFormat',
        t: 'select',
        l: 'opt.dateFormat',
        d: 'dmy',
        c: [
          { v: 'dmy', l: 'dd/mm/yyyy' },
          { v: 'ymd', l: 'yyyy-mm-dd' },
          { v: 'mdy', l: 'mm/dd/yyyy' },
        ],
      },
      {
        k: 'decimal',
        t: 'select',
        l: 'opt.decimal',
        d: '.',
        c: [
          { v: '.', l: '1250.50' },
          { v: ',', l: '1250,50' },
        ],
      },
      sheetField,
      encodingField,
    ],
  },
  {
    id: 'sheet-pdf',
    cat: 'data',
    icon: 'print-outline',
    accepts: SHEET,
    min: 1,
    out: 'pdf',
    badge: 'popular',
    keywords: 'excel to pdf table print imprimer',
    options: [
      { ...sheetField, d: 'all' },
      {
        k: 'orientation',
        t: 'select',
        l: 'opt.orientation',
        d: 'auto',
        c: [
          { v: 'auto', l: 'opt.auto' },
          { v: 'portrait', l: 'opt.portrait' },
          { v: 'landscape', l: 'opt.landscape' },
        ],
      },
    ],
  },
  {
    id: 'json-format',
    cat: 'data',
    icon: 'code-slash-outline',
    accepts: ['json', 'txt'],
    min: 1,
    out: 'text',
    keywords: 'json pretty minify beautify validate',
    options: [
      {
        k: 'mode',
        t: 'select',
        l: 'opt.mode',
        d: 'pretty',
        c: [
          { v: 'pretty', l: 'opt.json.pretty' },
          { v: 'minify', l: 'opt.json.minify' },
          { v: 'sort', l: 'opt.json.sort' },
        ],
      },
    ],
  },

  // ───────────── DOCS ─────────────
  { id: 'word-pdf', cat: 'docs', icon: 'document-text-outline', accepts: ['docx'], min: 1, out: 'pdf', badge: 'popular', keywords: 'word docx to pdf convertir وورد' },
  {
    id: 'word-text',
    cat: 'docs',
    icon: 'reader-outline',
    accepts: ['docx'],
    min: 1,
    out: 'text',
    keywords: 'word docx text html extract',
    options: [
      {
        k: 'to',
        t: 'select',
        l: 'opt.to',
        d: 'txt',
        c: [
          { v: 'txt', l: 'Text (.txt)' },
          { v: 'html', l: 'HTML' },
        ],
      },
    ],
  },
  {
    id: 'text-pdf',
    cat: 'docs',
    icon: 'newspaper-outline',
    accepts: TEXT,
    min: 1,
    out: 'pdf',
    keywords: 'txt markdown html to pdf notes',
    options: [
      {
        k: 'font',
        t: 'select',
        l: 'opt.font',
        d: 'sans',
        c: [
          { v: 'sans', l: 'Sans' },
          { v: 'serif', l: 'Serif' },
          { v: 'mono', l: 'Mono' },
        ],
      },
      {
        k: 'size',
        t: 'select',
        l: 'opt.fontSize',
        d: '11',
        c: [
          { v: '9', l: '9 pt' },
          { v: '11', l: '11 pt' },
          { v: '13', l: '13 pt' },
          { v: '16', l: '16 pt' },
        ],
      },
      { k: 'markdown', t: 'toggle', l: 'opt.renderMarkdown', d: true },
    ],
  },
  { id: 'ocr-text', cat: 'docs', icon: 'scan-outline', accepts: ['pdf', ...IMG], min: 1, sources: ['camera', 'gallery', 'files'], out: 'text', ordered: true, badge: 'new', keywords: 'ocr image to text extract copy texte photo استخراج النص' },
  { id: 'write-pdf', cat: 'docs', icon: 'pencil-outline', accepts: [], min: 0, out: 'pdf', screen: '/write', badge: 'new', keywords: 'note letter write type compose pdf lettre رسالة' },
  { id: 'text-tools', cat: 'docs', icon: 'text-outline', accepts: [], min: 0, out: 'none', screen: '/text', keywords: 'uppercase lowercase count words digits arabic case' },

  // ───────────── ARCHIVE ─────────────
  {
    id: 'zip-create',
    cat: 'archive',
    icon: 'archive-outline',
    accepts: '*',
    min: 1,
    sources: ['files', 'gallery'],
    out: 'archive',
    keywords: 'zip compress bundle password encrypt compresser mot de passe ضغط كلمة السر',
    options: [
      { k: 'password', t: 'password', l: 'opt.zipPassword', d: '', hint: 'hint.zipPassword' },
      {
        k: 'encryption',
        t: 'select',
        l: 'opt.encryption',
        d: 'aes',
        c: [
          { v: 'aes', l: 'AES-256' },
          { v: 'zipcrypto', l: 'opt.zipcrypto' },
        ],
        hint: 'hint.encryption',
      },
    ],
  },
  {
    id: 'rename',
    cat: 'archive',
    icon: 'text-outline',
    accepts: '*',
    min: 1,
    sources: ['files', 'gallery'],
    out: 'same',
    ordered: true,
    badge: 'new',
    keywords: 'batch rename numbering renommer lot إعادة التسمية',
    options: [
      { k: 'pattern', t: 'text', l: 'opt.pattern', d: '{name}', ph: 'Facture_{n}_{date}', hint: 'hint.rename' },
      { k: 'start', t: 'number', l: 'opt.startAt', d: '1', min: 0 },
      { k: 'find', t: 'text', l: 'opt.find', d: '' },
      { k: 'replace', t: 'text', l: 'opt.replaceWith', d: '' },
      {
        k: 'case',
        t: 'select',
        l: 'opt.case',
        d: 'keep',
        c: [
          { v: 'keep', l: 'opt.keep' },
          { v: 'lower', l: 'abc' },
          { v: 'upper', l: 'ABC' },
          { v: 'title', l: 'Abc' },
        ],
      },
      {
        k: 'spaces',
        t: 'select',
        l: 'opt.spaces',
        d: 'keep',
        c: [
          { v: 'keep', l: 'opt.keep' },
          { v: '_', l: 'a_b' },
          { v: '-', l: 'a-b' },
          { v: '', l: 'ab' },
        ],
      },
    ],
  },
  { id: 'unzip', cat: 'archive', icon: 'folder-open-outline', accepts: ['zip'], min: 1, max: 1, out: 'other', keywords: 'extract unzip décompresser فك' },

  // ───────────── UTILITIES ─────────────
  { id: 'cloud-open', cat: 'utils', icon: 'cloud-outline', accepts: [], min: 0, out: 'none', screen: '/cloud', badge: 'new', keywords: 'google drive onedrive dropbox nextcloud cloud nuage سحابة' },
  { id: 'link-open', cat: 'utils', icon: 'link-outline', accepts: [], min: 0, out: 'none', screen: '/link', badge: 'new', keywords: 'url link download google drive docs sheets dropbox onedrive github lien télécharger رابط تحميل' },
  { id: 'qr-make', cat: 'utils', icon: 'qr-code-outline', accepts: [], min: 0, out: 'image', screen: '/qr', badge: 'popular', keywords: 'qr code wifi link generator' },
  { id: 'qr-scan', cat: 'utils', icon: 'scan-circle-outline', accepts: [], min: 0, out: 'none', screen: '/scan', keywords: 'scan barcode reader lecteur' },
  { id: 'words', cat: 'utils', icon: 'cash-outline', accepts: [], min: 0, out: 'none', screen: '/words', badge: 'pro', keywords: 'montant en lettres chèque amount words تفقيط' },
  { id: 'units', cat: 'utils', icon: 'speedometer-outline', accepts: [], min: 0, out: 'none', screen: '/units', keywords: 'unit converter km miles celsius' },
  { id: 'hash', cat: 'utils', icon: 'finger-print-outline', accepts: '*', min: 1, out: 'none', keywords: 'checksum md5 sha256 sha1 integrity verify' },
  {
    id: 'base64',
    cat: 'utils',
    icon: 'code-working-outline',
    accepts: '*',
    min: 1,
    out: 'same',
    keywords: 'base64 encode decode data uri',
    options: [
      {
        k: 'mode',
        t: 'select',
        l: 'opt.mode',
        d: 'encode',
        c: [
          { v: 'encode', l: 'opt.b64.encode' },
          { v: 'datauri', l: 'opt.b64.datauri' },
          { v: 'decode', l: 'opt.b64.decode' },
        ],
      },
    ],
  },
];

export const TOOL_BY_ID: Record<string, ToolDef> = Object.fromEntries(TOOLS.map((t) => [t.id, t]));

export const acceptsFile = (t: ToolDef, name: string) => t.accepts === '*' || t.accepts.includes(extOf(name));

/** Tools that can take this file as input (for "Open any file"). */
export function toolsFor(name: string): ToolDef[] {
  return TOOLS.filter((t) => t.min > 0 && acceptsFile(t, name)).sort((a, b) => score(b, name) - score(a, name));
}
// Specific tools first: an exact-type tool beats a "*" tool; popular before others.
const score = (t: ToolDef, name: string) => (t.accepts === '*' ? 0 : 10) + (t.badge === 'popular' ? 3 : 0) + (kindOf(name) === t.cat ? 1 : 0);

const REP_EXT: Partial<Record<Kind, string>> = { pdf: 'pdf', image: 'jpg', sheet: 'xlsx', text: 'txt', archive: 'zip', doc: 'docx' };
/** Next-step suggestions after a tool produced files of this kind. */
export function chainTargets(kind: Kind, exclude?: string): ToolDef[] {
  const ext = REP_EXT[kind];
  return TOOLS.filter((t) => t.id !== exclude && t.min > 0 && t.accepts !== '*' && !!ext && t.accepts.includes(ext));
}

export const recipeable = (t: ToolDef) => !t.screen && t.min > 0;

export function defaultOptions(t: ToolDef): OptValues {
  return Object.fromEntries((t.options ?? []).map((f) => [f.k, f.d]));
}

export function visibleFields(t: ToolDef, v: OptValues): Field[] {
  return (t.options ?? []).filter((f) => !f.when || f.when[1].includes(String(v[f.when[0]])));
}

/** Output kind for a concrete input (resolves 'same'). */
export function outKind(t: ToolDef, inputName?: string): Kind | 'none' {
  if (t.out === 'same') return inputName ? kindOf(inputName) : 'other';
  return t.out;
}
