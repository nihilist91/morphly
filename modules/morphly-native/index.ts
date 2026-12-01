// JS side of modules/morphly-native (Android). Missing in Expo Go / web: callers get `available: false`.
import { requireOptionalNativeModule } from 'expo';

export interface NativeOcrLine {
  text: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  block: number;
  /** Word boxes (left/right) — used to split table cells */
  words?: { text: string; left: number; right: number }[];
}
export interface NativeOcrResult {
  width: number;
  height: number;
  text: string;
  lines: NativeOcrLine[];
}
export interface NativeScanResult {
  pages: string[];
  pdf: string | null;
}

interface MorphlyNativeModule {
  recognizeText(uri: string): Promise<NativeOcrResult>;
  scanDocument(pageLimit: number, galleryImport: boolean): Promise<NativeScanResult | null>;
}

const native = requireOptionalNativeModule<MorphlyNativeModule>('MorphlyNative');

export const available = !!native;

export function recognizeText(uri: string): Promise<NativeOcrResult> {
  if (!native) return Promise.reject(Object.assign(new Error('OCR is not available in this build'), { code: 'ERR_UNAVAILABLE' }));
  return native.recognizeText(uri);
}

export function scanDocument(pageLimit = 0, galleryImport = true): Promise<NativeScanResult | null> {
  if (!native) return Promise.reject(Object.assign(new Error('Scanner is not available in this build'), { code: 'ERR_UNAVAILABLE' }));
  return native.scanDocument(pageLimit, galleryImport);
}
