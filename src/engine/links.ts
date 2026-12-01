// Turns share links from cloud drives into direct-download URLs (no URL class: React Native's is incomplete).
import { toBase64, ToolError, utf8 } from './bytes';

export type Provider = 'gdrive' | 'gdoc' | 'gsheet' | 'gslides' | 'dropbox' | 'onedrive' | 'github' | 'web';

export interface LinkPlan {
  provider: Provider;
  /** Direct download URL */
  url: string;
  /** Fallback file name when the server sends none */
  nameHint: string;
}

/** Export formats Google offers per document type (first = default). */
export const GOOGLE_FORMATS: Record<'gdoc' | 'gsheet' | 'gslides', string[]> = {
  gdoc: ['pdf', 'docx', 'txt'],
  gsheet: ['xlsx', 'pdf', 'csv'],
  gslides: ['pdf', 'pptx'],
};

/** Picks the first http(s) link out of any text ("check this https://… thanks"). Bare domains get https://. */
export function extractUrl(text: string): string | null {
  const m = /https?:\/\/[^\s<>"'`]+/i.exec(text);
  if (m) return m[0].replace(/[).,;!?]+$/, '');
  const bare = /\b((?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"'`]*)/i.exec(text.trim());
  return bare ? `https://${bare[1].replace(/[).,;!?]+$/, '')}` : null;
}

const hostOf = (u: string) => (/^https?:\/\/([^/?#:]+)/i.exec(u)?.[1] ?? '').toLowerCase();
const pathOf = (u: string) => /^https?:\/\/[^/?#]+([^?#]*)/i.exec(u)?.[1] ?? '/';
const lastSegment = (u: string) => {
  const seg = pathOf(u).split('/').filter(Boolean).pop() ?? '';
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
};
const setParam = (u: string, k: string, v: string) => {
  const [base, hash = ''] = u.split('#');
  const re = new RegExp(`([?&])${k}=[^&]*`);
  const out = re.test(base) ? base.replace(re, `$1${k}=${v}`) : `${base}${base.includes('?') ? '&' : '?'}${k}=${v}`;
  return hash ? `${out}#${hash}` : out;
};
const b64url = (s: string) => toBase64(utf8(s)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function resolveLink(raw: string, format?: string): LinkPlan {
  const url = extractUrl(raw);
  if (!url) throw new ToolError('badLink');
  const host = hostOf(url);
  const path = pathOf(url);

  // Google Docs / Sheets / Slides → export
  const g = /^\/(document|spreadsheets|presentation)\/d\/([\w-]{20,})/.exec(path);
  if (host === 'docs.google.com' && g) {
    const kind = g[1] === 'document' ? 'gdoc' : g[1] === 'spreadsheets' ? 'gsheet' : 'gslides';
    const fmt = format && GOOGLE_FORMATS[kind].includes(format) ? format : GOOGLE_FORMATS[kind][0];
    return { provider: kind, url: `https://docs.google.com/${g[1]}/d/${g[2]}/export?format=${fmt}`, nameHint: `google_${g[1]}.${fmt}` };
  }

  // Google Drive files
  if (host === 'drive.google.com' || host === 'drive.usercontent.google.com' || host === 'docs.google.com') {
    if (/\/folders\//.test(path)) throw new ToolError('folderLink');
    const id = /\/file\/d\/([\w-]{20,})/.exec(path)?.[1] ?? /[?&]id=([\w-]{20,})/.exec(url)?.[1];
    if (!id) throw new ToolError('badLink');
    // confirm=t skips the "can't scan this file for viruses" page on big files.
    return { provider: 'gdrive', url: `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`, nameHint: 'drive_file' };
  }

  // Dropbox: dl=1 gives the file instead of the preview page
  if (host === 'dropbox.com' || host.endsWith('.dropbox.com')) {
    if (/^\/(sh|scl\/fo)\//.test(path)) throw new ToolError('folderLink');
    return { provider: 'dropbox', url: setParam(url.replace(/[?&]raw=1/, ''), 'dl', '1'), nameHint: lastSegment(url) || 'dropbox_file' };
  }

  // OneDrive personal (1drv.ms / onedrive.live.com) → shares API; SharePoint / OneDrive for work → download=1
  if (host === '1drv.ms' || host === 'onedrive.live.com') {
    return { provider: 'onedrive', url: `https://api.onedrive.com/v1.0/shares/u!${b64url(url)}/root/content`, nameHint: 'onedrive_file' };
  }
  if (host.endsWith('.sharepoint.com')) {
    return { provider: 'onedrive', url: setParam(url, 'download', '1'), nameHint: lastSegment(url) || 'onedrive_file' };
  }

  // GitHub file page → raw file
  const gh = /^\/([^/]+)\/([^/]+)\/blob\/(.+)$/.exec(path);
  if (host === 'github.com' && gh) {
    return { provider: 'github', url: `https://raw.githubusercontent.com/${gh[1]}/${gh[2]}/${gh[3]}`, nameHint: lastSegment(url) };
  }

  return { provider: 'web', url, nameHint: lastSegment(url) || 'download' };
}

/** A login/preview page instead of the file means the link isn't shared publicly. */
export function looksLikeHtml(head: Uint8Array) {
  const s = String.fromCharCode(...head.subarray(0, 256)).trimStart().toLowerCase();
  return s.startsWith('<!doctype html') || s.startsWith('<html');
}
