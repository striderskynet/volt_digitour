import type { CatalogItem, Category, DiagramNode, Language, NodeProps, Project } from '../types';
import { BUILTIN_BY_ID, BUILTIN_CATALOG, CATEGORIES, CATEGORY_BY_ID, CUSTOM_CATEGORY, ICONS, iconPath } from '../data';
import { getLanguage } from '../i18n.svelte';
import { normalizeText } from '../utils';

export const ALL_CATEGORIES: Category[] = [...CATEGORIES, CUSTOM_CATEGORY];

export function allDefinitions(project?: Pick<Project, 'custom'> | null): CatalogItem[] {
  return [...BUILTIN_CATALOG, ...(project?.custom ?? [])];
}

export function definitionOf(project: Pick<Project, 'custom'> | null | undefined, nodeOrType: DiagramNode | string | null | undefined): CatalogItem | null {
  if (!nodeOrType) return null;
  const type = typeof nodeOrType === 'string' ? nodeOrType : nodeOrType.type;
  if (type === '__note') return null;
  return BUILTIN_BY_ID[type] ?? project?.custom?.find(item => item.id === type) ?? null;
}

export function categoryOf(def: CatalogItem | null | undefined): Category {
  if (!def) return CUSTOM_CATEGORY;
  return CATEGORY_BY_ID[def.category] ?? CUSTOM_CATEGORY;
}

export function categoryColor(def: CatalogItem | null | undefined): string {
  return categoryOf(def).color || '#5079a6';
}

export function catalogName(def: CatalogItem | null | undefined, lang: Language = getLanguage()): string {
  if (!def) return '';
  return lang === 'es' ? def.nameEs || def.name : def.name;
}

export function catalogDescription(def: CatalogItem | null | undefined, lang: Language = getLanguage()): string {
  if (!def) return '';
  return lang === 'es' ? def.descriptionEs || def.description : def.description;
}

export function categoryName(category: Pick<Category, 'id' | 'name' | 'nameEs'> | string, lang: Language = getLanguage()): string {
  const cat = typeof category === 'string' ? CATEGORY_BY_ID[category] ?? CUSTOM_CATEGORY : category;
  if (lang === 'es') return cat.nameEs || cat.name;
  return cat.name;
}

export function portLabel(port: { label?: string; labelEs?: string } | null | undefined, lang: Language = getLanguage()): string {
  if (!port) return '';
  return lang === 'es' ? port.labelEs || port.label || '' : port.label || '';
}

export function localizedDefaults(def: CatalogItem | null | undefined, lang: Language = getLanguage()): NodeProps {
  if (!def) return {};
  return { ...(lang === 'es' ? def.defaultsEs || def.defaults : def.defaults) };
}

export function catalogIcon(def: CatalogItem | null | undefined): string {
  return iconPath(def?.icon || 'box');
}

export function searchableCatalogText(def: CatalogItem): string {
  const joined = [
    def.name,
    def.nameEs,
    def.description,
    def.descriptionEs,
    categoryName(categoryOf(def), 'en'),
    categoryName(categoryOf(def), 'es'),
    def.id,
    Object.values(def.defaults || {}).join(' '),
    Object.values(def.defaultsEs || {}).join(' ')
  ].join(' ');
  return normalizeText(joined).replace(/(\d)\s+(ma|a|v|kw|kwh|w)\b/g, '$1$2');
}

export function matchesCatalogSearch(def: CatalogItem, search: string): boolean {
  const terms = normalizeText(search).replace(/(\d)\s+(ma|a|v|kw|kwh|w)\b/g, '$1$2').split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const haystack = searchableCatalogText(def);
  return terms.every(term => haystack.includes(term));
}

export function customCategoryName(): string {
  return getLanguage() === 'es' ? CUSTOM_CATEGORY.nameEs : CUSTOM_CATEGORY.name;
}

export function availableIconNames(): string[] {
  const preferred = [
    'breaker', 'rcd', 'switch', 'solar', 'inverter', 'battery', 'socket', 'light', 'home', 'appliance', 'oven', 'cooktop',
    'dishwasher', 'washer', 'dryer', 'vmc', 'hood', 'heater', 'pellet_stove', 'wood_stove', 'speaker', 'ev', 'sensor',
    'meter', 'ground', 'box', 'router', 'ethernet', 'wifi', 'nas', 'pc', 'printer', 'printer3d'
  ];
  return preferred.filter(name => Object.prototype.hasOwnProperty.call(ICONS, name));
}
