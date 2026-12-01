import { ToolError } from '@/engine/bytes';
import { hasKey, t, tx } from '@/i18n/core';

/** User-facing message for anything a tool can throw. */
export function errorText(e: unknown) {
  const code = e instanceof ToolError ? e.code : (e as { code?: string })?.code;
  if (code && hasKey(`err.${code}`)) return tx(`err.${code}`);
  return `${t('err.generic')}: ${String((e as Error)?.message ?? e).slice(0, 160)}`;
}
