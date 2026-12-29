import dictionary from './data/i18n-es.json';
import type { Language } from './types';

const es: Record<string, string> = dictionary as Record<string, string>;

let current = $state<Language>('en');

export function getLanguage(): Language {
  return current;
}

export function setLanguage(language: Language): void {
  current = language === 'es' ? 'es' : 'en';
  if (typeof document !== 'undefined') document.documentElement.lang = current;
}

/** Messages are authored in English. Spanish strings live in i18n-es.json; unknown keys fall back to English. */
export function t(key: string, vars: Record<string, string | number> = {}): string {
  const text = current === 'es' ? (es[key] ?? key) : key;
  return String(text).replace(/\{([a-zA-Z0-9_]+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole
  );
}

export function locale(): string {
  return current === 'es' ? 'es-ES' : 'en-GB';
}
