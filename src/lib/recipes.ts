import { tx } from '@/i18n/core';
import type { Recipe } from '@/lib/types';

/** Built-in recipe names are i18n keys; user recipes are plain text. */
export const recipeName = (r: Pick<Recipe, 'name'>) => tx(r.name);
