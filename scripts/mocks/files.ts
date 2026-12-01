// Node stand-in for src/platform/files.ts (local runner tests only).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { mimeOf, safeName } from '../../src/engine/bytes';
import type { FileRef } from '../../src/lib/types';

const ROOT = mkdtempSync(join(tmpdir(), 'morphly-run-'));
export class Dir {
  constructor(public path: string) {
    mkdirSync(path, { recursive: true });
  }
  list() {
    return readdirSync(this.path);
  }
  delete() {
    rmSync(this.path, { recursive: true, force: true });
  }
}
let n = 0;
export const newJobDir = () => new Dir(join(ROOT, 'outputs', `job${++n}`));
export const newScratchDir = () => new Dir(join(ROOT, 'scratch', `s${++n}`));
const p = (uri: string) => uri.replace(/^file:\/\//, '');
export const readBytes = async (uri: string) => new Uint8Array(readFileSync(p(uri)));
export const readText = async (uri: string) => readFileSync(p(uri), 'utf8');
export const ref = (path: string, name = basename(path)): FileRef => ({ uri: `file://${path}`, name, size: statSync(path).size, mime: mimeOf(name) });
export async function writeFile(dir: Dir, name: string, data: Uint8Array | string) {
  const f = join(dir.path, safeName(name));
  writeFileSync(f, data);
  return ref(f);
}
export async function adopt(dir: Dir, uri: string, name: string) {
  const f = join(dir.path, safeName(name));
  renameSync(p(uri), f);
  return ref(f);
}
export async function digest(f: FileRef, algo: string) {
  return createHash(algo.replace('-', '').toLowerCase()).update(readFileSync(p(f.uri))).digest('hex');
}
export function deleteJobOf(files: FileRef[]) {
  for (const f of files) {
    const d = p(f.uri).replace(/\/[^/]*$/, '');
    if (d.includes('/outputs/') && existsSync(d)) rmSync(d, { recursive: true, force: true });
  }
}
export const fileRef = ref;
