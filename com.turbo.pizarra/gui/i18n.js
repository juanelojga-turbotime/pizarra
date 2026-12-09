// Language and strings. No DOM: tests import it under node.
import en from './strings/en.js';
import es from './strings/es.js';

export const TABLES = { en, es };

// Spanish if a Spanish entry comes before any English one, else English
// (whiteboard-frontend.md, section 4; the design system's rule).
export function pickLanguage(languages) {
  for (const tag of languages || []) {
    const lang = String(tag).toLowerCase().slice(0, 2);
    if (lang === 'es') return 'es';
    if (lang === 'en') return 'en';
  }
  return 'en';
}

export function makeT(lang) {
  const table = TABLES[lang] || en;
  return (key, vars = {}) => {
    const text = table[key] ?? en[key] ?? key;
    return text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
  };
}
