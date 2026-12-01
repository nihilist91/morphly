import { create } from 'zustand';
import * as db from '@/db/database';
import { setLang } from '@/i18n/core';
import type { FileRef, HistoryItem, Recipe, SavedSignature, Settings, Step } from '@/lib/types';
import { DEFAULT_SETTINGS } from '@/lib/types';
import { defaultOptions, TOOL_BY_ID, type OptValues } from '@/tools/catalog';

type ToolPrefs = ReturnType<typeof db.loadToolPrefs>;

interface AppState {
  ready: boolean;
  settings: Settings;
  favorites: string[];
  history: HistoryItem[];
  recipes: Recipe[];
  signatures: SavedSignature[];
  toolPrefs: ToolPrefs;
  /** Files handed to the next screen (open-any-file, "continue with…", history re-use). */
  inbox: FileRef[] | null;
  /** Steps done in the current chain, so it can be saved as a recipe. */
  chain: Step[];

  init: () => void;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  toggleFavorite: (id: string) => void;
  optionsFor: (toolId: string) => OptValues;
  rememberUse: (toolId: string, opts: OptValues) => void;

  addHistory: (h: Omit<HistoryItem, 'id' | 'createdAt'>) => HistoryItem;
  removeHistory: (id: string) => void;
  clearHistory: () => void;
  pruneHistory: (before: number) => void;

  saveRecipe: (r: Omit<Recipe, 'id' | 'uses' | 'createdAt'> & { id?: string }) => Recipe;
  deleteRecipe: (id: string) => void;
  bumpRecipe: (id: string) => void;

  addSignature: (s: Omit<SavedSignature, 'id' | 'createdAt'>) => SavedSignature;
  removeSignature: (id: string) => void;

  setInbox: (files: FileRef[] | null) => void;
  takeInbox: () => FileRef[] | null;
  pushChain: (s: Step) => void;
  resetChain: () => void;
}

const BUILTIN_RECIPES: Omit<Recipe, 'uses' | 'createdAt'>[] = [
  {
    id: 'b-photos-pdf',
    name: 'recipe.b.photosPdf',
    builtin: true,
    steps: [
      { toolId: 'img-to-pdf', opts: { pageSize: 'a4', orientation: 'auto', margin: '18', shrink: true } },
      { toolId: 'pdf-compress', opts: { level: 'strong' } },
    ],
  },
  {
    id: 'b-share-photos',
    name: 'recipe.b.sharePhotos',
    builtin: true,
    steps: [
      { toolId: 'img-strip', opts: {} },
      { toolId: 'img-compress', opts: { quality: '0.7', maxSide: '1920', to: 'jpg' } },
    ],
  },
  {
    id: 'b-archive-copy',
    name: 'recipe.b.archiveCopy',
    builtin: true,
    steps: [
      { toolId: 'pdf-watermark', opts: { ...defaultOptions(TOOL_BY_ID['pdf-watermark']), preset: 'COPIE', opacity: '0.12' } },
      { toolId: 'pdf-numbers', opts: { ...defaultOptions(TOOL_BY_ID['pdf-numbers']), format: '{n} / {total}', position: 'br' } },
    ],
  },
  {
    id: 'b-excel-print',
    name: 'recipe.b.excelPrint',
    builtin: true,
    steps: [
      { toolId: 'sheet-pdf', opts: { sheet: 'all', orientation: 'auto' } },
      { toolId: 'pdf-numbers', opts: { ...defaultOptions(TOOL_BY_ID['pdf-numbers']), format: 'Page {n} sur {total}' } },
    ],
  },
  {
    id: 'b-booklet',
    name: 'recipe.b.booklet',
    builtin: true,
    steps: [
      { toolId: 'pdf-numbers', opts: defaultOptions(TOOL_BY_ID['pdf-numbers']) },
      { toolId: 'pdf-nup', opts: { per: '2' } },
    ],
  },
];

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  settings: DEFAULT_SETTINGS,
  favorites: [],
  history: [],
  recipes: [],
  signatures: [],
  toolPrefs: {},
  inbox: null,
  chain: [],

  init: () => {
    if (get().ready) return;
    db.migrate();
    const settings = db.loadSettings();
    setLang(settings.lang);
    const seeded = db.db.getFirstSync<{ value: string }>("SELECT value FROM settings WHERE key = 'seeded'");
    if (!seeded) {
      const now = Date.now();
      BUILTIN_RECIPES.forEach((r, i) => db.upsertRecipe({ ...r, uses: 0, createdAt: now - i }));
      db.saveFavorites(['pdf-merge', 'img-to-pdf', 'pdf-compress', 'scan-pdf']);
      db.db.runSync("INSERT OR REPLACE INTO settings (key, value) VALUES ('seeded', 'true')");
    }
    set({
      ready: true,
      settings,
      favorites: db.listFavorites(),
      history: db.listHistory(),
      recipes: db.listRecipes(),
      signatures: db.listSignatures(),
      toolPrefs: db.loadToolPrefs(),
    });
  },

  setSetting: (key, value) => {
    db.saveSetting(key, value);
    if (key === 'lang') setLang(value as Settings['lang']);
    set({ settings: { ...get().settings, [key]: value } });
  },

  toggleFavorite: (id) => {
    const cur = get().favorites;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    db.saveFavorites(next);
    set({ favorites: next });
  },

  optionsFor: (toolId) => {
    const t = TOOL_BY_ID[toolId];
    if (!t) return {};
    const base = defaultOptions(t);
    const mem = get().toolPrefs[toolId]?.opts ?? {};
    // Only keep remembered values for fields that still exist.
    for (const k of Object.keys(base)) if (k in mem && !/password/i.test(k)) base[k] = mem[k];
    return base;
  },
  rememberUse: (toolId, opts) => {
    db.saveToolUse(toolId, opts);
    set({ toolPrefs: db.loadToolPrefs() });
  },

  addHistory: (h) => {
    const item: HistoryItem = { ...h, id: db.newId(), createdAt: Date.now() };
    db.insertHistory(item);
    set({ history: [item, ...get().history] });
    return item;
  },
  removeHistory: (id) => {
    db.deleteHistory(id);
    set({ history: get().history.filter((h) => h.id !== id) });
  },
  clearHistory: () => {
    db.clearHistory();
    set({ history: [] });
  },
  pruneHistory: (before) => {
    db.deleteHistoryBefore(before);
    set({ history: get().history.filter((h) => h.createdAt >= before) });
  },

  saveRecipe: (r) => {
    const existing = r.id ? get().recipes.find((x) => x.id === r.id) : undefined;
    const rec: Recipe = { id: r.id ?? db.newId(), name: r.name, steps: r.steps, builtin: existing?.builtin, uses: existing?.uses ?? 0, createdAt: existing?.createdAt ?? Date.now() };
    db.upsertRecipe(rec);
    set({ recipes: db.listRecipes() });
    return rec;
  },
  deleteRecipe: (id) => {
    db.deleteRecipe(id);
    set({ recipes: get().recipes.filter((r) => r.id !== id) });
  },
  bumpRecipe: (id) => {
    db.bumpRecipe(id);
    set({ recipes: db.listRecipes() });
  },

  addSignature: (s) => {
    const sig: SavedSignature = { ...s, id: db.newId(), createdAt: Date.now() };
    db.insertSignature(sig);
    set({ signatures: [sig, ...get().signatures] });
    return sig;
  },
  removeSignature: (id) => {
    db.deleteSignature(id);
    set({ signatures: get().signatures.filter((s) => s.id !== id) });
  },

  setInbox: (files) => set({ inbox: files }),
  takeInbox: () => {
    const f = get().inbox;
    set({ inbox: null });
    return f;
  },
  pushChain: (s) => set({ chain: [...get().chain, s] }),
  resetChain: () => set({ chain: [] }),
}));

/** Recipe names of built-ins are i18n keys; user recipes are plain text. */
export const isBuiltinName = (name: string) => name.startsWith('recipe.b.');
