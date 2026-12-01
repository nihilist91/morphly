import { unzipSync, zipSync, type Zippable } from 'fflate';
import { extOf, ToolError, uniqueNames, type OutFile } from './bytes';

// Already-compressed formats are stored as-is (level 0) — recompressing them wastes time for ~0 gain.
const STORED = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'mp4', 'mp3', 'zip', 'docx', 'xlsx', 'pptx', 'apk', 'pdf']);

export function zipFiles(files: OutFile[]): Uint8Array {
  if (!files.length) throw new ToolError('noInput');
  const z: Zippable = {};
  for (const f of uniqueNames(files)) z[f.name] = [f.bytes, { level: STORED.has(extOf(f.name)) ? 0 : 6 }];
  return zipSync(z);
}

export function unzipFile(bytes: Uint8Array): OutFile[] {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch (e) {
    throw new ToolError('badZip', String((e as Error)?.message ?? e));
  }
  const files = Object.entries(entries)
    .filter(([name]) => !name.endsWith('/') && !name.startsWith('__MACOSX/') && !/(^|\/)\.DS_Store$/.test(name))
    // Flatten folders into the name so outputs stay in one place: "docs/a.pdf" → "docs_a.pdf"
    .map(([name, b]) => ({ name: name.replace(/^\/+/, '').split('/').filter((p) => p && p !== '..').join('_'), bytes: b }));
  if (!files.length) throw new ToolError('emptyZip');
  return uniqueNames(files);
}
