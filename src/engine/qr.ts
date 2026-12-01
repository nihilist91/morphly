import makeQr from 'qrcode-generator';
import { utf8 } from './bytes';
import { encodePng } from './png';

// UTF-8 so Arabic / accents survive in any scanner.
// eslint-disable-next-line import/no-named-as-default-member
makeQr.stringToBytes = (s: string) => Array.from(utf8(s));

export type QrLevel = 'L' | 'M' | 'Q' | 'H';

export function qrMatrix(data: string, level: QrLevel = 'M'): boolean[][] {
  const q = makeQr(0, level);
  q.addData(data, 'Byte');
  q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
}

const hexRgb = (h: string) => {
  const n = parseInt(h.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export function qrSvg(m: boolean[][], o: { margin?: number; fg?: string; bg?: string; size?: number } = {}) {
  const margin = o.margin ?? 4;
  const n = m.length + margin * 2;
  let d = '';
  m.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) d += `M${x + margin} ${y + margin}h1v1h-1z`;
    }),
  );
  const size = o.size ?? 512;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="${o.bg ?? '#ffffff'}"/><path d="${d}" fill="${o.fg ?? '#000000'}"/></svg>`;
}

export function qrPng(m: boolean[][], o: { margin?: number; fg?: string; bg?: string; scale?: number } = {}) {
  const margin = o.margin ?? 4;
  const scale = o.scale ?? 16;
  const n = (m.length + margin * 2) * scale;
  const [fr, fg, fb] = hexRgb(o.fg ?? '#000000');
  const [br, bg, bb] = hexRgb(o.bg ?? '#ffffff');
  const px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    const my = Math.floor(y / scale) - margin;
    for (let x = 0; x < n; x++) {
      const mx = Math.floor(x / scale) - margin;
      const on = my >= 0 && mx >= 0 && my < m.length && mx < m.length && m[my][mx];
      const i = (y * n + x) * 4;
      px[i] = on ? fr : br;
      px[i + 1] = on ? fg : bg;
      px[i + 2] = on ? fb : bb;
      px[i + 3] = 255;
    }
  }
  return encodePng(n, n, px);
}

// ---------- payload builders ----------
const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
export type QrKind = 'url' | 'text' | 'wifi' | 'phone' | 'sms' | 'email' | 'contact' | 'geo';

export function qrPayload(kind: QrKind, f: Record<string, string>): string {
  switch (kind) {
    case 'url': {
      const u = (f.url ?? '').trim();
      return u && !/^[a-z][a-z0-9+.-]*:/i.test(u) ? `https://${u}` : u;
    }
    case 'wifi':
      return `WIFI:T:${f.security || 'WPA'};S:${esc(f.ssid ?? '')};${f.security === 'nopass' ? '' : `P:${esc(f.password ?? '')};`}${f.hidden === 'true' ? 'H:true;' : ''};`;
    case 'phone':
      return `tel:${(f.phone ?? '').replace(/[^\d+]/g, '')}`;
    case 'sms':
      return `SMSTO:${(f.phone ?? '').replace(/[^\d+]/g, '')}:${f.message ?? ''}`;
    case 'email':
      return `mailto:${f.email ?? ''}${f.subject || f.body ? `?subject=${encodeURIComponent(f.subject ?? '')}&body=${encodeURIComponent(f.body ?? '')}` : ''}`;
    case 'contact':
      return ['BEGIN:VCARD', 'VERSION:3.0', `N:${esc(f.last ?? '')};${esc(f.first ?? '')}`, `FN:${esc(`${f.first ?? ''} ${f.last ?? ''}`.trim())}`, f.org ? `ORG:${esc(f.org)}` : '', f.phone ? `TEL;TYPE=CELL:${f.phone}` : '', f.email ? `EMAIL:${f.email}` : '', 'END:VCARD']
        .filter(Boolean)
        .join('\n');
    case 'geo':
      return `geo:${(f.lat ?? '').trim()},${(f.lng ?? '').trim()}`;
    default:
      return f.text ?? '';
  }
}

/** Understands what a scanned code contains so the scanner can offer the right action. */
export function parseScanned(data: string): { kind: QrKind; fields: Record<string, string> } {
  if (/^WIFI:/i.test(data)) {
    const get = (k: string) => new RegExp(`[:;]${k}:((?:\\\\.|[^;])*)`, 'i').exec(data)?.[1]?.replace(/\\(.)/g, '$1') ?? '';
    return { kind: 'wifi', fields: { ssid: get('S'), password: get('P'), security: get('T') || 'nopass' } };
  }
  if (/^https?:\/\//i.test(data)) return { kind: 'url', fields: { url: data } };
  if (/^tel:/i.test(data)) return { kind: 'phone', fields: { phone: data.slice(4) } };
  if (/^(smsto|sms):/i.test(data)) {
    const [, phone = '', message = ''] = data.split(':');
    return { kind: 'sms', fields: { phone, message } };
  }
  if (/^mailto:/i.test(data)) return { kind: 'email', fields: { email: data.slice(7).split('?')[0] } };
  if (/^BEGIN:VCARD/i.test(data)) return { kind: 'contact', fields: { raw: data, name: /FN:(.*)/.exec(data)?.[1] ?? '' } };
  if (/^geo:/i.test(data)) {
    const [lat, lng] = data.slice(4).split(/[,?]/);
    return { kind: 'geo', fields: { lat, lng } };
  }
  return { kind: 'text', fields: { text: data } };
}
