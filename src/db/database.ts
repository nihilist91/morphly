import * as SQLite from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import type { HistoryItem, Recipe, SavedSignature, Settings } from '@/lib/types';
import { DEFAULT_SETTINGS } from '@/lib/types';

export const db = SQLite.openDatabaseSync('morphly.db');

const MIGRATIONS: string[] = [
  // v1
  `
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS history (
    id TEXT PRIMARY KEY NOT NULL,
    tool_id TEXT NOT NULL,
    title TEXT NOT NULL,
    inputs TEXT NOT NULL,
    outputs TEXT NOT NULL,
    note TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_history_created ON history(created_at);
  CREATE TABLE IF NOT EXISTS recipes (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    steps TEXT NOT NULL,
    uses INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS signatures (
    id TEXT PRIMARY KEY NOT NULL,
    paths TEXT NOT NULL,
    pad_w REAL NOT NULL,
    pad_h REAL NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS favorites (tool_id TEXT PRIMARY KEY NOT NULL, position INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS tool_prefs (tool_id TEXT PRIMARY KEY NOT NULL, opts TEXT NOT NULL, uses INTEGER NOT NULL DEFAULT 0, last_used INTEGER);
  `,
];

export function migrate() {
  db.execSync('PRAGMA journal_mode = WAL;');
  const row = db.getFirstSync<{ user_version: number }>('PRAGMA user_version');
  let v = row?.user_version ?? 0;
  while (v < MIGRATIONS.length) {
    db.withTransactionSync(() => {
      db.execSync(MIGRATIONS[v]);
      db.execSync(`PRAGMA user_version = ${v + 1}`);
    });
    v++;
  }
}

export const newId = () => randomUUID();

const parse = <T>(s: string | null | undefined, fallback: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
};

// ---------- settings ----------
export function loadSettings(): Settings {
  const rows = db.getAllSync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const s: Settings = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in s) (s as unknown as Record<string, unknown>)[r.key] = parse(r.value, null);
  return s;
}
export function saveSetting(key: keyof Settings, value: unknown) {
  db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, JSON.stringify(value));
}

// ---------- history ----------
type HRow = { id: string; tool_id: string; title: string; inputs: string; outputs: string; note: string | null; created_at: number };
const toHistory = (r: HRow): HistoryItem => ({ id: r.id, toolId: r.tool_id, title: r.title, inputs: parse(r.inputs, []), outputs: parse(r.outputs, []), note: r.note, createdAt: r.created_at });

export const listHistory = () => db.getAllSync<HRow>('SELECT * FROM history ORDER BY created_at DESC LIMIT 500').map(toHistory);
export function insertHistory(h: HistoryItem) {
  db.runSync('INSERT INTO history (id, tool_id, title, inputs, outputs, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', h.id, h.toolId, h.title, JSON.stringify(h.inputs), JSON.stringify(h.outputs), h.note, h.createdAt);
}
export const deleteHistory = (id: string) => db.runSync('DELETE FROM history WHERE id = ?', id);
export const clearHistory = () => db.runSync('DELETE FROM history');
export const deleteHistoryBefore = (ts: number) => db.runSync('DELETE FROM history WHERE created_at < ?', ts);

// ---------- recipes ----------
type RRow = { id: string; name: string; steps: string; uses: number; created_at: number };
export const listRecipes = (): Recipe[] =>
  db.getAllSync<RRow>('SELECT * FROM recipes ORDER BY uses DESC, created_at DESC').map((r) => ({ id: r.id, name: r.name, steps: parse(r.steps, []), builtin: r.id.startsWith('b-'), uses: r.uses, createdAt: r.created_at }));
export function upsertRecipe(r: Recipe) {
  db.runSync('INSERT OR REPLACE INTO recipes (id, name, steps, uses, created_at) VALUES (?, ?, ?, ?, ?)', r.id, r.name, JSON.stringify(r.steps), r.uses, r.createdAt);
}
export const deleteRecipe = (id: string) => db.runSync('DELETE FROM recipes WHERE id = ?', id);
export const bumpRecipe = (id: string) => db.runSync('UPDATE recipes SET uses = uses + 1 WHERE id = ?', id);

// ---------- signatures ----------
type SRow = { id: string; paths: string; pad_w: number; pad_h: number; created_at: number };
export const listSignatures = (): SavedSignature[] =>
  db.getAllSync<SRow>('SELECT * FROM signatures ORDER BY created_at DESC').map((r) => ({ id: r.id, paths: parse(r.paths, []), padW: r.pad_w, padH: r.pad_h, createdAt: r.created_at }));
export function insertSignature(s: SavedSignature) {
  db.runSync('INSERT INTO signatures (id, paths, pad_w, pad_h, created_at) VALUES (?, ?, ?, ?, ?)', s.id, JSON.stringify(s.paths), s.padW, s.padH, s.createdAt);
}
export const deleteSignature = (id: string) => db.runSync('DELETE FROM signatures WHERE id = ?', id);

// ---------- favorites & per-tool memory ----------
export const listFavorites = () => db.getAllSync<{ tool_id: string }>('SELECT tool_id FROM favorites ORDER BY position').map((r) => r.tool_id);
export function saveFavorites(ids: string[]) {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM favorites');
    ids.forEach((id, i) => db.runSync('INSERT INTO favorites (tool_id, position) VALUES (?, ?)', id, i));
  });
}
export function loadToolPrefs(): Record<string, { opts: Record<string, string | boolean>; uses: number; lastUsed: number | null }> {
  const rows = db.getAllSync<{ tool_id: string; opts: string; uses: number; last_used: number | null }>('SELECT * FROM tool_prefs');
  return Object.fromEntries(rows.map((r) => [r.tool_id, { opts: parse(r.opts, {}), uses: r.uses, lastUsed: r.last_used }]));
}
export function saveToolUse(id: string, opts: Record<string, string | boolean>) {
  // Passwords are never remembered.
  const safe = Object.fromEntries(Object.entries(opts).filter(([k]) => !/password/i.test(k)));
  db.runSync(
    'INSERT INTO tool_prefs (tool_id, opts, uses, last_used) VALUES (?, ?, 1, ?) ON CONFLICT(tool_id) DO UPDATE SET opts = excluded.opts, uses = uses + 1, last_used = excluded.last_used',
    id,
    JSON.stringify(safe),
    Date.now(),
  );
}
