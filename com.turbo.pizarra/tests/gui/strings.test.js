import { test } from 'node:test';
import assert from 'node:assert/strict';
import en from '../../gui/strings/en.js';
import es from '../../gui/strings/es.js';
import pt from '../../gui/strings/pt.js';
import { pickLanguage, makeT } from '../../gui/i18n.js';

const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('en and es have the same keys', () => {
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort());
});

test('en and es have the same placeholders', () => {
  for (const key of Object.keys(en)) assert.deepEqual(placeholders(es[key]), placeholders(en[key]), key);
});

test('pt has the same keys and placeholders as en', () => {
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
  for (const key of Object.keys(en)) assert.deepEqual(placeholders(pt[key]), placeholders(en[key]), key);
  for (const [key, value] of Object.entries(pt)) assert.ok(value.trim(), key);
});

test('language: the saved one wins over the browser, then browser, then English', () => {
  assert.equal(pickLanguage(['en-US'], 'es'), 'es');
  assert.equal(pickLanguage(['es-EC'], 'pt'), 'pt');
  assert.equal(pickLanguage(['pt-BR', 'en'], null), 'pt');
  assert.equal(pickLanguage(['de'], 'fr'), 'en');
  assert.equal(pickLanguage([], null), 'en');
});

test('board list grid (issues #172, #174): new keys, and "Hosted by" is gone', () => {
  for (const strings of [en, es, pt]) {
    for (const key of ['list.emptyBoard', 'list.sharedWithNames', 'list.edited']) assert.ok(strings[key], key);
    for (const key of ['list.hostedByYou', 'list.hostedBy', 'list.hostedByAdmin']) assert.equal(strings[key], undefined, key);
    assert.match(strings['list.edited'], /^\p{Lu}/u, 'list.edited starts with a capital');
  }
});

test('no string is empty', () => {
  for (const [key, value] of [...Object.entries(en), ...Object.entries(es)]) assert.ok(value.trim(), key);
});

test('every error code has a string, in both languages', async () => {
  // The back end's codes are read from backend/core/errors.py, so a new code
  // there fails here until it has its text (whiteboard-frontend.md, section 20).
  const { readFileSync } = await import('node:fs');
  const py = readFileSync(new URL('../../backend/core/errors.py', import.meta.url), 'utf8');
  const block = /CODES = \(([^)]*)\)/.exec(py)[1];
  const backend = [...block.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
  assert.ok(backend.includes('held') && backend.length > 15);
  for (const code of [...backend, 'server_error', 'offline', 'share_ended', 'bad_request']) {
    assert.ok(en[`error.${code}`], code);
    assert.ok(es[`error.${code}`], code);
    assert.ok(pt[`error.${code}`], code);
  }
});

test('language: Spanish only when it comes before English', () => {
  assert.equal(pickLanguage(['es-EC', 'en-US']), 'es');
  assert.equal(pickLanguage(['en-US', 'es']), 'en');
  assert.equal(pickLanguage(['fr-FR', 'es-ES']), 'es');
  assert.equal(pickLanguage(['de']), 'en');
  assert.equal(pickLanguage([]), 'en');
});

test('placeholders are filled', () => {
  assert.equal(makeT('es')('error.held', { name: 'Ana' }), 'Ana tiene esto seleccionado.');
  assert.equal(makeT('en')('no.such.key'), 'no.such.key');
});
