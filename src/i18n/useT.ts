import { useMemo } from 'react';
import { useApp } from '@/store/useApp';
import { t, tx, type TKey, type TParams } from './core';

/** Subscribes the component to language changes; returns a translator whose identity changes with the language. */
export function useT() {
  const lang = useApp((s) => s.settings.lang);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => Object.assign((key: TKey, params?: TParams) => t(key, params), { x: (k: string, p?: TParams) => tx(k, p) }), [lang]);
}

export { t, tx };
