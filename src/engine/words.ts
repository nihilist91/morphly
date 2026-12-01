// Amounts in words ("montant en lettres") — French, Arabic, English. Built for cheques, invoices and TGR forms.
export type WordsLang = 'fr' | 'ar' | 'en';
export type Currency = 'MAD' | 'EUR' | 'USD' | 'none';

export const MAX_AMOUNT = 999_999_999_999.99;

// ---------------- French ----------------
const FR_U = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
const FR_T = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];

function fr100(n: number, final: boolean): string {
  if (n < 17) return FR_U[n];
  if (n < 20) return 'dix-' + FR_U[n - 10];
  const t = Math.floor(n / 10);
  const u = n % 10;
  if (t === 7) return u === 1 ? 'soixante et onze' : 'soixante-' + fr100(10 + u, final);
  if (t === 9) return 'quatre-vingt-' + fr100(10 + u, final);
  if (t === 8) return u === 0 ? (final ? 'quatre-vingts' : 'quatre-vingt') : 'quatre-vingt-' + FR_U[u];
  return FR_T[t] + (u === 0 ? '' : u === 1 ? ' et un' : '-' + FR_U[u]);
}
function fr1000(n: number, final: boolean): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const hs = h === 0 ? '' : h === 1 ? 'cent' : `${FR_U[h]} cent${r === 0 && final ? 's' : ''}`;
  return [hs, r ? fr100(r, final) : ''].filter(Boolean).join(' ');
}
export function frInt(n: number): string {
  if (n === 0) return 'zéro';
  const parts: string[] = [];
  const scales: [number, string, string][] = [
    [1e9, 'milliard', 'milliards'],
    [1e6, 'million', 'millions'],
  ];
  let rest = n;
  for (const [v, one, many] of scales) {
    const q = Math.floor(rest / v);
    if (q) parts.push(q === 1 ? `un ${one}` : `${fr1000(q, true)} ${many}`);
    rest %= v;
  }
  const th = Math.floor(rest / 1000);
  if (th) parts.push(th === 1 ? 'mille' : `${fr1000(th, false)} mille`);
  rest %= 1000;
  if (rest) parts.push(fr1000(rest, true));
  return parts.join(' ');
}

// ---------------- English ----------------
const EN_U = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_T = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function en1000(n: number) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const rs = r < 20 ? (r ? EN_U[r] : '') : EN_T[Math.floor(r / 10)] + (r % 10 ? '-' + EN_U[r % 10] : '');
  return [h ? `${EN_U[h]} hundred` : '', rs].filter(Boolean).join(' ');
}
export function enInt(n: number): string {
  if (n === 0) return 'zero';
  const parts: string[] = [];
  let rest = n;
  for (const [v, w] of [
    [1e9, 'billion'],
    [1e6, 'million'],
    [1e3, 'thousand'],
  ] as const) {
    const q = Math.floor(rest / v);
    if (q) parts.push(`${en1000(q)} ${w}`);
    rest %= v;
  }
  if (rest) parts.push(en1000(rest));
  return parts.join(' ');
}

// ---------------- Arabic ----------------
const AR_U = ['صفر', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة'];
const AR_TEEN = ['', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const AR_T = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const AR_H = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

function ar100(n: number) {
  if (n <= 10) return AR_U[n];
  if (n < 20) return AR_TEEN[n - 10];
  const u = n % 10;
  return u ? `${AR_U[u]} و${AR_T[Math.floor(n / 10)]}` : AR_T[Math.floor(n / 10)];
}
function ar1000(n: number) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? AR_H[h] : '', r ? ar100(r) : ''].filter(Boolean).join(' و');
}
/** Counted-noun form for a scale word (ألف / مليون / مليار). */
function arScale(q: number, one: string, two: string, few: string, accus: string) {
  if (q === 1) return one;
  if (q === 2) return two;
  if (q <= 10) return `${ar1000(q)} ${few}`;
  const r = q % 100;
  return `${ar1000(q)} ${r >= 11 && r <= 99 ? accus : one}`;
}
export function arInt(n: number): string {
  if (n === 0) return AR_U[0];
  const parts: string[] = [];
  let rest = n;
  const scales: [number, string, string, string, string][] = [
    [1e9, 'مليار', 'ملياران', 'مليارات', 'مليارا'],
    [1e6, 'مليون', 'مليونان', 'ملايين', 'مليونا'],
    [1e3, 'ألف', 'ألفان', 'آلاف', 'ألفا'],
  ];
  for (const [v, one, two, few, acc] of scales) {
    const q = Math.floor(rest / v);
    if (q) parts.push(arScale(q, one, two, few, acc));
    rest %= v;
  }
  if (rest) parts.push(ar1000(rest));
  return parts.join(' و');
}
/** Picks the right noun form after a number (درهم / درهمان / دراهم / درهما). */
function arNoun(n: number, f: { one: string; two: string; few: string; acc: string }) {
  if (n === 1) return `${f.one} واحد`;
  if (n === 2) return f.two;
  const r = n % 100;
  const words = arInt(n)
    // idafa: "مائتان/ألفان" lose their nūn right before the counted noun
    .replace(/مائتان$/, 'مائتا')
    .replace(/ألفان$/, 'ألفا')
    .replace(/مليونان$/, 'مليونا');
  if (r >= 3 && r <= 10) return `${words} ${f.few}`;
  if (r >= 11 && r <= 99) return `${words} ${f.acc}`;
  return `${words} ${f.one}`;
}

const AR_CUR: Record<Exclude<Currency, 'none'>, [{ one: string; two: string; few: string; acc: string }, { one: string; two: string; few: string; acc: string }]> = {
  MAD: [
    { one: 'درهم', two: 'درهمان', few: 'دراهم', acc: 'درهما' },
    { one: 'سنتيم', two: 'سنتيمان', few: 'سنتيمات', acc: 'سنتيما' },
  ],
  EUR: [
    { one: 'يورو', two: 'يوروان', few: 'يوروهات', acc: 'يورو' },
    { one: 'سنت', two: 'سنتان', few: 'سنتات', acc: 'سنتا' },
  ],
  USD: [
    { one: 'دولار', two: 'دولاران', few: 'دولارات', acc: 'دولارا' },
    { one: 'سنت', two: 'سنتان', few: 'سنتات', acc: 'سنتا' },
  ],
};

const FR_CUR: Record<Exclude<Currency, 'none'>, [string, string, string, string]> = {
  MAD: ['dirham', 'dirhams', 'centime', 'centimes'],
  EUR: ['euro', 'euros', 'centime', 'centimes'],
  USD: ['dollar', 'dollars', 'cent', 'cents'],
};
const EN_CUR: Record<Exclude<Currency, 'none'>, [string, string, string, string]> = {
  MAD: ['dirham', 'dirhams', 'centime', 'centimes'],
  EUR: ['euro', 'euros', 'cent', 'cents'],
  USD: ['dollar', 'dollars', 'cent', 'cents'],
};

/** Parses "1 250,50", "1,250.50", "1250.5", "١٢٥٠٫٥" → 1250.5 */
export function parseAmount(raw: string): number | null {
  let s = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[٫]/g, '.')
    .replace(/[٬\s  ']/g, '')
    .trim();
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) && v <= MAX_AMOUNT ? v : null;
}

export function amountInWords(amount: number, lang: WordsLang, currency: Currency = 'MAD', o: { cheque?: boolean } = {}): string {
  const whole = Math.floor(amount + 1e-9);
  const cents = Math.round((amount - whole) * 100);
  let out: string;
  if (lang === 'fr') {
    if (currency === 'none') out = frInt(whole) + (cents ? ` virgule ${frInt(cents)}` : '');
    else {
      const [one, many, cOne, cMany] = FR_CUR[currency];
      const roundMillions = whole >= 1e6 && whole % 1e6 === 0;
      out = `${frInt(whole)} ${roundMillions ? 'de ' : ''}${whole > 1 ? many : one}`;
      if (cents) out += ` et ${frInt(cents)} ${cents > 1 ? cMany : cOne}`;
    }
    return o.cheque ? out.toUpperCase() : out;
  }
  if (lang === 'en') {
    if (currency === 'none') out = enInt(whole) + (cents ? ` point ${cents.toString().split('').map((d) => EN_U[+d]).join(' ')}` : '');
    else {
      const [one, many, cOne, cMany] = EN_CUR[currency];
      out = `${enInt(whole)} ${whole === 1 ? one : many}`;
      if (cents) out += ` and ${enInt(cents)} ${cents === 1 ? cOne : cMany}`;
    }
    return o.cheque ? out.replace(/^./, (c) => c.toUpperCase()) + ' only' : out;
  }
  // Arabic
  if (currency === 'none') out = arInt(whole) + (cents ? ` فاصلة ${arInt(cents)}` : '');
  else {
    const [main, sub] = AR_CUR[currency];
    out = whole === 0 ? `صفر ${main.one}` : arNoun(whole, main);
    if (cents) out += ` و${arNoun(cents, sub)}`;
  }
  return o.cheque ? `فقط ${out} لا غير` : out;
}
