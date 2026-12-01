import type { Lang } from '@/i18n/core';
import type { OptValues } from '@/tools/catalog';

/** A file the app can read: a picked input or a produced output. */
export interface FileRef {
  uri: string;
  name: string;
  size: number;
  mime?: string;
}

export interface Step {
  toolId: string;
  opts: OptValues;
}

export interface Recipe {
  id: string;
  name: string;
  steps: Step[];
  builtin?: boolean;
  uses: number;
  createdAt: number;
}

export interface HistoryItem {
  id: string;
  /** Tool id, or "recipe:<id>" */
  toolId: string;
  title: string;
  inputs: { name: string; size: number }[];
  outputs: FileRef[];
  note: string | null;
  createdAt: number;
}

export interface SavedSignature {
  id: string;
  paths: string[];
  padW: number;
  padH: number;
  createdAt: number;
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type AutoClean = 'never' | '1' | '7' | '30';

export interface Settings {
  lang: Lang;
  theme: ThemeMode;
  haptics: boolean;
  /** SAF folder the user picked for "Save to device" (content:// tree uri). */
  saveDir: string | null;
  autoClean: AutoClean;
  onboarded: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  lang: 'en',
  theme: 'system',
  haptics: true,
  saveDir: null,
  autoClean: '30',
  onboarded: false,
};
