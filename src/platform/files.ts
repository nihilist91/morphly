// Everything that touches the phone's storage: pickers, the app's output folder, save/share/open.
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { extOf, kindOf, mimeOf, safeName, sniff, ToolError, uniqueNames } from '@/engine/bytes';
import { looksLikeHtml, type LinkPlan } from '@/engine/links';
import { zipFiles } from '@/engine/archive';
import type { FileRef } from '@/lib/types';
import type { ToolDef } from '@/tools/catalog';

// ---------- folders ----------
function ensure(d: Directory) {
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}
export const outputsRoot = () => ensure(new Directory(Paths.document, 'outputs'));
const scratchRoot = () => ensure(new Directory(Paths.cache, 'work'));

/** Every run writes into its own folder so names never clash and history can delete a whole job. */
export function newJobDir(): Directory {
  return ensure(new Directory(outputsRoot(), `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`));
}
export const newScratchDir = () => ensure(new Directory(scratchRoot(), `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`));

export async function readBytes(uri: string): Promise<Uint8Array> {
  return new File(uri).bytes();
}
export async function readText(uri: string): Promise<string> {
  return new File(uri).text();
}

export function fileRef(f: File, name?: string): FileRef {
  const n = name ?? f.name;
  return { uri: f.uri, name: n, size: f.size ?? 0, mime: mimeOf(n) };
}

export async function writeFile(dir: Directory, name: string, data: Uint8Array | string): Promise<FileRef> {
  const f = new File(dir, safeName(name));
  if (f.exists) f.delete();
  f.create({ intermediates: true });
  await f.write(data);
  return fileRef(f);
}

/** Moves a file produced by a native module (cache) into a job folder under a nicer name. */
export async function adopt(dir: Directory, uri: string, name: string): Promise<FileRef> {
  const src = new File(uri);
  const dest = new File(dir, safeName(name));
  if (dest.exists) dest.delete();
  await src.move(dest);
  return fileRef(dest);
}

export function deleteJobOf(files: FileRef[]) {
  const dirs = new Set(files.map((f) => f.uri.replace(/\/[^/]*$/, '')));
  for (const d of dirs) {
    try {
      if (d.includes('/outputs/')) {
        const dir = new Directory(d);
        if (dir.exists) dir.delete();
      }
    } catch {
      // already gone
    }
  }
}

export const exists = (f: FileRef) => {
  try {
    return new File(f.uri).exists;
  } catch {
    return false;
  }
};

/** Deletes output folders older than `days` days and the scratch area. Returns freed bytes. */
export function cleanOutputs(days: number | null): number {
  let freed = 0;
  const limit = days == null ? Infinity : Date.now() - days * 86400_000;
  try {
    for (const item of outputsRoot().list()) {
      if (!(item instanceof Directory)) continue;
      const info = item.info();
      if (days === 0 || (info.modificationTime ?? 0) < limit) {
        freed += info.size ?? 0;
        item.delete();
      }
    }
    // Scratch holds files that just arrived (shares, unlocked copies): only drop folders older than an hour.
    for (const item of scratchRoot().list()) {
      if (!(item instanceof Directory)) continue;
      const info = item.info();
      if ((info.modificationTime ?? 0) < Date.now() - 3600_000) {
        freed += info.size ?? 0;
        item.delete();
      }
    }
  } catch {
    // best effort
  }
  return freed;
}

export function storageUsed(): number {
  try {
    return outputsRoot().info().size ?? 0;
  } catch {
    return 0;
  }
}

// ---------- pickers ----------
function mimeFilter(accepts: ToolDef['accepts']): string[] {
  if (accepts === '*' || !accepts.length) return ['*/*'];
  if (accepts.every((e) => e === 'pdf')) return ['application/pdf'];
  if (accepts.every((e) => kindOf(`x.${e}`) === 'image')) return ['image/*'];
  if (accepts.every((e) => e === 'zip')) return ['application/zip', 'application/x-zip-compressed'];
  // Spreadsheets/Word/text files come with inconsistent MIME types from other apps: let everything through and filter by name.
  return ['*/*'];
}

/** Picked files whose name lacks an extension get one from their first bytes. */
async function fixName(f: FileRef): Promise<FileRef> {
  if (extOf(f.name)) return f;
  try {
    const head = (await readBytes(f.uri)).subarray(0, 4096);
    const ext = sniff(head);
    return ext ? { ...f, name: `${f.name}.${ext}` } : f;
  } catch {
    return f;
  }
}

export async function pickFiles(accepts: ToolDef['accepts'], multiple: boolean): Promise<FileRef[]> {
  const r = await DocumentPicker.getDocumentAsync({ type: mimeFilter(accepts), multiple, copyToCacheDirectory: true });
  if (r.canceled) return [];
  return Promise.all(r.assets.map((a) => fixName({ uri: a.uri, name: a.name || 'file', size: a.size ?? new File(a.uri).size ?? 0, mime: a.mimeType ?? undefined })));
}

function assetRef(a: ImagePicker.ImagePickerAsset, i: number): FileRef {
  const ext = extOf(a.fileName ?? '') || (a.mimeType?.split('/')[1] ?? 'jpg').replace('jpeg', 'jpg');
  const name = a.fileName && extOf(a.fileName) ? a.fileName : `photo_${new Date().toISOString().slice(0, 10)}_${i + 1}.${ext}`;
  return { uri: a.uri, name, size: a.fileSize ?? new File(a.uri).size ?? 0, mime: a.mimeType ?? mimeOf(name) };
}

export async function pickImages(multiple: boolean): Promise<FileRef[]> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: multiple, selectionLimit: multiple ? 0 : 1, quality: 1, exif: false, orderedSelection: true });
  if (r.canceled) return [];
  return r.assets.map(assetRef);
}

export async function takePhoto(): Promise<FileRef | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('camera-denied');
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.92, exif: false });
  if (r.canceled) return null;
  return assetRef(r.assets[0], Date.now() % 1000);
}

// ---------- save / share / open ----------
export class SaveDirLost extends Error {}

/** Writes copies into a user-chosen folder (Storage Access Framework). Returns the folder uri used. */
export async function saveToDevice(files: FileRef[], dirUri: string | null): Promise<{ dir: string; count: number }> {
  let dir: Directory;
  let count = 0;
  try {
    dir = dirUri ? new Directory(dirUri) : await Directory.pickDirectoryAsync();
  } catch (e) {
    if (dirUri) throw new SaveDirLost(String(e));
    throw e;
  }
  for (const f of files) {
    try {
      const dest = dir.createFile(f.name, f.mime ?? mimeOf(f.name));
      await dest.write(await readBytes(f.uri));
      count++;
    } catch (e) {
      // A remembered folder can lose its permission (app reinstalled, folder deleted): ask again.
      if (dirUri && count === 0) throw new SaveDirLost(String(e));
      throw e;
    }
  }
  return { dir: dir.uri, count };
}

/** Android's share sheet takes one file: several outputs are bundled as a ZIP first. */
export async function shareFiles(files: FileRef[], title?: string) {
  if (!files.length) return;
  let target = files[0];
  if (files.length > 1) {
    const zip = zipFiles(await Promise.all(uniqueNames(files).map(async (f) => ({ name: f.name, bytes: await readBytes(f.uri) }))));
    target = await writeFile(newScratchDir(), `${title ? safeName(title) : 'morphly'}.zip`, zip);
  }
  await Sharing.shareAsync(target.uri, { mimeType: target.mime ?? mimeOf(target.name), dialogTitle: target.name });
}

/** Opens the file in another app (PDF reader, gallery…); falls back to the share sheet. */
export async function openFile(f: FileRef) {
  const file = new File(f.uri);
  try {
    if (await file.canPreview({ mimeType: f.mime ?? mimeOf(f.name) })) {
      await file.preview({ mimeType: f.mime ?? mimeOf(f.name), title: f.name });
      return;
    }
  } catch {
    // fall through
  }
  await Sharing.shareAsync(f.uri, { mimeType: f.mime ?? mimeOf(f.name), dialogTitle: f.name });
}

export async function digest(f: FileRef, algo: 'MD5' | 'SHA-1' | 'SHA-256' | 'SHA-512') {
  return new File(f.uri).digest(algo);
}

/** Copies a picked/received file into a scratch folder (incoming shares live in volatile cache). */
export async function stash(f: FileRef): Promise<FileRef> {
  const dest = new File(newScratchDir(), safeName(f.name));
  await new File(f.uri).copy(dest);
  return fileRef(dest, f.name);
}

// ---------- links (Drive, Dropbox, OneDrive, any URL) ----------
/** Downloads a resolved share link into scratch. The only place Morphly goes online — and only when asked. */
export async function downloadLink(plan: LinkPlan, onProgress: (done: number, total: number) => void, signal?: AbortSignal): Promise<FileRef> {
  const dir = newScratchDir();
  let file: File;
  try {
    file = await File.downloadFileAsync(plan.url, dir, { idempotent: true, signal, onProgress: (p) => onProgress(p.bytesWritten, p.totalBytes) });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (/abort|cancel/i.test(msg)) throw new ToolError('cancelled');
    if (/\b(401|403|404)\b/.test(msg)) throw new ToolError(plan.provider === 'web' ? 'notFound' : 'privateLink');
    throw new ToolError('network', msg);
  }
  const head = (await file.bytes()).subarray(0, 4096);
  if (plan.provider !== 'web' && looksLikeHtml(head)) {
    file.delete();
    throw new ToolError('privateLink');
  }
  let name = file.name && file.name !== 'download' ? file.name : plan.nameHint;
  // Servers often answer "uc" or "content": give the file a real extension.
  const real = sniff(head);
  if (!extOf(name) || (real && kindOf(name) === 'other')) name = `${name.replace(/\.[a-z0-9]{1,8}$/i, '')}.${real ?? (looksLikeHtml(head) ? 'html' : 'bin')}`;
  name = safeName(name);
  if (name === file.name) return fileRef(file);
  const dest = new File(dir, name);
  await file.move(dest);
  return fileRef(dest);
}
