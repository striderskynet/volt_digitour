import { afterEach, describe, expect, it } from 'vitest';
import { getLanguage, locale, setLanguage, t } from './i18n.svelte';
import dictionary from './data/i18n-es.json';

const es = dictionary as Record<string, string>;

afterEach(() => setLanguage('en'));

describe('interface language', () => {
  it('defaults to English and switches to Spanish', () => {
    expect(getLanguage()).toBe('en');
    expect(t('Save')).toBe('Save');
    expect(locale()).toBe('en-GB');
    setLanguage('es');
    expect(getLanguage()).toBe('es');
    expect(t('Save')).toBe('Guardar');
    expect(t('Overview')).toBe('Vista general');
    expect(locale()).toBe('es-ES');
  });

  it('interpolates placeholders and falls back to English when a key is missing', () => {
    setLanguage('es');
    expect(t('Page {page} of {total}', { page: 2, total: 3 })).toBe('Página 2 de 3');
    expect(t('A sentence that is not in the dictionary')).toBe('A sentence that is not in the dictionary');
    expect(t('Hello {name}', { other: 'x' })).toBe('Hello {name}');
  });

  it('keeps Spanish placeholders aligned with the English source keys', () => {
    const placeholders = (value: string) => (value.match(/\{[a-zA-Z0-9_]+\}/g) || []).sort().join('|');
    for (const [key, value] of Object.entries(es)) {
      expect(typeof value, key).toBe('string');
      expect(value.trim().length, key).toBeGreaterThan(0);
      expect(placeholders(value), key).toBe(placeholders(key));
    }
  });

  it('uses no em dash or en dash in the Spanish dictionary', () => {
    for (const [key, value] of Object.entries(es)) {
      expect(/[\u2014\u2013]/.test(key), key).toBe(false);
      expect(/[\u2014\u2013]/.test(value), key).toBe(false);
    }
  });
});
