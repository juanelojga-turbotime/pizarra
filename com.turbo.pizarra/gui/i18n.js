// Language and strings. No DOM: tests import it under node.
import en from './strings/en.js';
import es from './strings/es.js';
import pt from './strings/pt.js';

export const TABLES = { en, es, pt };

// The screen language. `saved` is the person's own choice, set by their Pana
// with set_language (get_language reads it), from the language its boss chats
// in most: it wins. Unset: the first browser language we have, else English.
export function pickLanguage(languages, saved = null) {
  if (saved && TABLES[saved]) return saved;
  for (const tag of languages || []) {
    const lang = String(tag).toLowerCase().slice(0, 2);
    if (TABLES[lang]) return lang;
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
