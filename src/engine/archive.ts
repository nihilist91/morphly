import { unzipSync, zipSync, type Zippable } from 'fflate';
import { extOf, ToolError, uniqueNames, type OutFile } from './bytes';
import { isEncryptedZip, unzipEncrypted, zipEncrypted, type ZipEncryption } from './zipcrypt';

// Already-compressed formats are stored as-is (level 0) — recompressing them wastes time for ~0 gain.
const STORED = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'mp4', 'mp3', 'zip', 'docx', 'xlsx', 'pptx', 'apk', 'pdf']);

export function zipFiles(files: OutFile[], o: { password?: string; encryption?: ZipEncryption } = {}): Uint8Array {
  if (!files.length) throw new ToolError('noInput');
  const named = uniqueNames(files);
  if (o.password) return zipEncrypted(named, o.password, o.encryption ?? 'aes');
  const z: Zippable = {};
  for (const f of named) z[f.name] = [f.bytes, { level: STORED.has(extOf(f.name)) ? 0 : 6 }];
  return zipSync(z);
}

/** Folders are flattened into the name ("docs/a.pdf" → "docs_a.pdf"); "..", macOS junk and folders are dropped. */
function tidy(entries: OutFile[]): OutFile[] {
  const files = entries
    .filter((f) => !f.name.endsWith('/') && !f.name.startsWith('__MACOSX/') && !/(^|\/)\.DS_Store$/.test(f.name))
    .map((f) => ({ name: f.name.replace(/^\/+/, '').split('/').filter((p) => p && p !== '..').join('_'), bytes: f.bytes }));
  if (!files.length) throw new ToolError('emptyZip');
  return uniqueNames(files);
}

export function unzipFile(bytes: Uint8Array, password?: string): OutFile[] {
  if (isEncryptedZip(bytes)) return tidy(unzipEncrypted(bytes, password));
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch (e) {
    throw new ToolError('badZip', String((e as Error)?.message ?? e));
  }
  return tidy(Object.entries(entries).map(([name, b]) => ({ name, bytes: b })));
}
