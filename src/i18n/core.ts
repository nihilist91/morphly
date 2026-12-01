import { ar } from './ar';
import { en, type TKey } from './en';
import { fr } from './fr';

export type { TKey };
export type Lang = 'en' | 'fr' | 'ar';
export type TParams = Record<string, string | number>;

const DICTS: Record<Lang, Record<TKey, string>> = { en, fr, ar };

let current: Lang = 'en';

/** Called by the store whenever the language setting is loaded or changed. */
export function setLang(l: Lang) {
  current = l;
}
export const getLang = () => current;

export function t(key: TKey, params?: TParams): string {
  let s = DICTS[current][key] ?? en[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** For catalog labels: an i18n key, or a raw label ("A4", "JPG") that is shown as-is. */
export function tx(keyOrText: string, params?: TParams): string {
  return keyOrText in en ? t(keyOrText as TKey, params) : keyOrText;
}

export const hasKey = (k: string, l: Lang = 'en') => k in DICTS[l];
export const dict = (l: Lang) => DICTS[l];

// Loaded lazily so the pure logic (and its tests) don't depend on React Native.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const rn = () => require('react-native') as typeof import('react-native');

export const isRTL = () => rn().I18nManager.isRTL;
export const wantsRTL = (l: Lang) => l === 'ar';

/** Schedules the layout direction for the next app start. Returns true if a reload is needed. */
export function applyDirection(l: Lang): boolean {
  const rtl = wantsRTL(l);
  const { I18nManager } = rn();
  if (I18nManager.isRTL === rtl) return false;
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  return true;
}
