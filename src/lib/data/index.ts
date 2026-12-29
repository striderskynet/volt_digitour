import raw from './catalog.json';
import type { CatalogItem, Category } from '../types';

interface RawCatalog {
  icons: Record<string, string>;
  categories: Category[];
  catalog: CatalogItem[];
}

const data = raw as unknown as RawCatalog;

export const ICONS: Record<string, string> = data.icons;
export const CATEGORIES: Category[] = data.categories;
export const BUILTIN_CATALOG: CatalogItem[] = data.catalog;

export const CATEGORY_BY_ID: Record<string, Category> = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));
export const BUILTIN_BY_ID: Record<string, CatalogItem> = Object.fromEntries(BUILTIN_CATALOG.map(d => [d.id, d]));

export const CUSTOM_CATEGORY: Category = {
  id: 'custom',
  name: 'Custom components',
  nameEs: 'Componentes personalizados',
  icon: 'box',
  color: '#586d87'
};

export function iconPath(name: string): string {
  return ICONS[name] ?? ICONS.box ?? '';
}
