// Batch rename: pattern with tokens + find/replace + case, previewable before anything is written.
import { baseOf, extOf, safeName } from './bytes';

export interface RenameOpts {
  /** Tokens: {name} {n} {date} {time} {ext} */
  pattern: string;
  start?: number;
  /** Zero-pad numbers to this many digits (0 = auto from the count) */
  digits?: number;
  find?: string;
  replace?: string;
  case?: 'keep' | 'lower' | 'upper' | 'title';
  /** Replace spaces with this (keep = leave spaces) */
  spaces?: 'keep' | '_' | '-' | '';
  date?: Date;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function renamePlan(names: string[], o: RenameOpts): string[] {
  const d = o.date ?? new Date();
  const date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const time = `${pad2(d.getHours())}${pad2(d.getMinutes())}`;
  const start = o.start ?? 1;
  const width = o.digits || String(start + names.length - 1).length;
  const seen = new Map<string, number>();
  return names.map((orig, i) => {
    const ext = extOf(orig);
    let base = baseOf(orig);
    if (o.find) base = base.split(o.find).join(o.replace ?? '');
    let out = (o.pattern || '{name}')
      .split('{name}')
      .join(base)
      .split('{n}')
      .join(String(start + i).padStart(width, '0'))
      .split('{date}')
      .join(date)
      .split('{time}')
      .join(time)
      .split('{ext}')
      .join(ext);
    if (o.case === 'lower') out = out.toLowerCase();
    else if (o.case === 'upper') out = out.toUpperCase();
    else if (o.case === 'title') out = out.toLowerCase().replace(/(^|[\s_\-.])([a-zà-ÿ])/g, (_, a, b) => a + b.toUpperCase());
    if (o.spaces && o.spaces !== 'keep') out = out.replace(/\s+/g, o.spaces);
    out = safeName(out.trim() || `file_${start + i}`);
    const e = o.case === 'upper' ? ext.toUpperCase() : ext;
    let name = e ? `${out}.${e}` : out;
    // Never produce two identical names in one batch.
    const key = name.toLowerCase();
    const k = (seen.get(key) ?? 0) + 1;
    seen.set(key, k);
    if (k > 1) name = e ? `${out} (${k}).${e}` : `${out} (${k})`;
    return name;
  });
}
