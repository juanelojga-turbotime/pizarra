import { test } from 'node:test';
import assert from 'node:assert/strict';
import en from '../../gui/strings/en.js';
import es from '../../gui/strings/es.js';
import { pickLanguage, makeT } from '../../gui/i18n.js';

const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('en and es have the same keys', () => {
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort());
});

test('en and es have the same placeholders', () => {
  for (const key of Object.keys(en)) assert.deepEqual(placeholders(es[key]), placeholders(en[key]), key);
});

test('no string is empty', () => {
  for (const [key, value] of [...Object.entries(en), ...Object.entries(es)]) assert.ok(value.trim(), key);
});

test('every error code has a string', () => {
  const codes = ['no_caller', 'not_member', 'identity_mismatch', 'role_refused', 'host_only', 'board_in_trash',
    'not_found', 'locked', 'text_locked', 'bad_input', 'too_large', 'limit_reached', 'internal',
    'server_error', 'offline', 'share_ended', 'bad_request'];
  for (const code of codes) assert.ok(en[`error.${code}`], code);
});

test('language: Spanish only when it comes before English', () => {
  assert.equal(pickLanguage(['es-EC', 'en-US']), 'es');
  assert.equal(pickLanguage(['en-US', 'es']), 'en');
  assert.equal(pickLanguage(['fr-FR', 'es-ES']), 'es');
  assert.equal(pickLanguage(['de']), 'en');
  assert.equal(pickLanguage([]), 'en');
});

test('placeholders are filled', () => {
  assert.equal(makeT('es')('error.text_locked', { name: 'Ana' }), 'Ana está editando este texto.');
  assert.equal(makeT('en')('no.such.key'), 'no.such.key');
});
