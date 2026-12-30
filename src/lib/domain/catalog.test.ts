import { describe, expect, it } from 'vitest';
import { BUILTIN_CATALOG, CATEGORIES, ICONS } from '../data';
import { catalogName, matchesCatalogSearch } from './catalog';

describe('embedded catalog', () => {
  it('keeps the full original library', () => {
    expect(BUILTIN_CATALOG).toHaveLength(364);
    expect(CATEGORIES).toHaveLength(17);
    expect(new Set(BUILTIN_CATALOG.map(item => item.id)).size).toBe(364);
    expect(CATEGORIES.every(category => BUILTIN_CATALOG.some(item => item.category === category.id))).toBe(true);
    expect(Object.keys(ICONS).length).toBeGreaterThanOrEqual(100);
  });

  it('has a real icon for every item and category', () => {
    expect(BUILTIN_CATALOG.every(item => typeof ICONS[item.icon] === 'string' && ICONS[item.icon].length > 0)).toBe(true);
    expect(CATEGORIES.every(category => typeof ICONS[category.icon] === 'string')).toBe(true);
  });

  it('offers English and Spanish names and descriptions for every component', () => {
    expect(catalogName(BUILTIN_CATALOG.find(item => item.id === 'mcb_1p'), 'en')).toBe('1P+N circuit breaker');
    expect(catalogName(BUILTIN_CATALOG.find(item => item.id === 'mcb_1p'), 'es')).toBe('Disyuntor 1P+N');
    expect(BUILTIN_CATALOG.every(item => item.nameEs && item.descriptionEs && item.defaultsEs)).toBe(true);
    expect(CATEGORIES.every(category => category.name && category.nameEs)).toBe(true);
    expect(BUILTIN_CATALOG.every(item => item.ports?.every(port => port.label && port.labelEs))).toBe(true);
  });

  it('searches across languages, references and ratings', () => {
    const breaker = BUILTIN_CATALOG.find(item => item.id === 'mcb_1p')!;
    expect(matchesCatalogSearch(breaker, '1P+N circuit breaker')).toBe(true);
    expect(matchesCatalogSearch(breaker, 'disyuntor 1p+n')).toBe(true);
    expect(matchesCatalogSearch(breaker, '16a')).toBe(true);
    expect(matchesCatalogSearch(breaker, 'solar inverter')).toBe(false);
  });
});
