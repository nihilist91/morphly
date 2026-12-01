import { ToolError } from './bytes';

/**
 * Parses a human page selection into groups of 0-based page indexes.
 *   "1-3, 5, 8-"   → [[0,1,2],[4],[7..last]]
 *   "odd" / "even" / "last" / "all"
 *   "-3" means 1-3; "5-" means 5 to the end. Arabic-Indic digits are accepted.
 * Each comma-separated part becomes one group (used by Split); flatten for Extract/Remove.
 */
export function parseRanges(input: string, total: number): number[][] {
  const text = toLatinDigits(input).toLowerCase().replace(/[–—]/g, '-').replace(/[;،]/g, ',').trim();
  if (!text) throw new ToolError('badRange');
  const groups: number[][] = [];
  for (const raw of text.split(',')) {
    const part = raw.replace(/\s+/g, '');
    if (!part) continue;
    if (part === 'all' || part === 'tout' || part === 'الكل') groups.push(seq(0, total - 1));
    else if (part === 'odd' || part === 'impair' || part === 'impaires') groups.push(seq(0, total - 1).filter((i) => i % 2 === 0));
    else if (part === 'even' || part === 'pair' || part === 'paires') groups.push(seq(0, total - 1).filter((i) => i % 2 === 1));
    else if (part === 'last' || part === 'dernière' || part === 'derniere' || part === 'z') groups.push([total - 1]);
    else {
      const m = /^(\d*)-(\d*|z|last)$/.exec(part);
      if (m) {
        const a = m[1] ? +m[1] : 1;
        const b = m[2] === '' || m[2] === 'z' || m[2] === 'last' ? total : +m[2];
        if (a < 1 || b < 1 || a > total) throw new ToolError('badRange', part);
        const lo = Math.min(a, b);
        const hi = Math.min(Math.max(a, b), total);
        groups.push(a <= b ? seq(lo - 1, hi - 1) : seq(lo - 1, hi - 1).reverse());
      } else if (/^\d+$/.test(part)) {
        const n = +part;
        if (n < 1 || n > total) throw new ToolError('badRange', part);
        groups.push([n - 1]);
      } else throw new ToolError('badRange', part);
    }
  }
  if (!groups.length || groups.every((g) => !g.length)) throw new ToolError('badRange');
  return groups.filter((g) => g.length);
}

export const flatRanges = (input: string, total: number) => parseRanges(input, total).flat();

/** Compact label for a group, e.g. [0,1,2] → "1-3". */
export const groupLabel = (g: number[]) => (g.length === 1 ? `${g[0] + 1}` : `${g[0] + 1}-${g[g.length - 1] + 1}`);

export function seq(a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}

export const toLatinDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
