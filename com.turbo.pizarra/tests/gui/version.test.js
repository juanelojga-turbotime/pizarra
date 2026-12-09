// Issue #67: the list's footer names the GUI bundle's version and the host's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GUI_VERSION, versionNote } from '../../gui/version.js';
import { makeT } from '../../gui/i18n.js';

test('GUI_VERSION is the manifest version (dev/bump_version.py keeps them in step)', () => {
  const manifest = JSON.parse(readFileSync(fileURLToPath(new URL('../../manifest.json', import.meta.url)), 'utf8'));
  // On a pull request the base may have been bumped since the branch was cut, and
  // only the bot's "Version" commit moves both numbers, so there compare the
  // major and minor only. On release/next and locally the whole number must agree.
  const cut = process.env.GITHUB_EVENT_NAME === 'pull_request' ? 2 : 3;
  const part = (v) => v.split('.').slice(0, cut).join('.');
  assert.equal(part(GUI_VERSION), part(manifest.version));
});

test('the same numbers are no mismatch', () => {
  assert.deepEqual(versionNote('0.13.10', '0.13.10'), { gui: '0.13.10', backend: '0.13.10', mismatch: false });
});

test('different numbers are a mismatch, in either direction', () => {
  assert.equal(versionNote('0.13.9', '0.13.10').mismatch, true);
  assert.equal(versionNote('0.13.10', '0.13.9').mismatch, true);
});

test('an unknown host version is no mismatch', () => {
  for (const unknown of [null, undefined, '', 'unknown', 7]) {
    const v = versionNote('0.13.10', unknown);
    assert.equal(v.mismatch, false);
    assert.equal(v.backend, null);
  }
});

test('both languages say it', () => {
  for (const lang of ['en', 'es']) {
    const t = makeT(lang);
    assert.match(t('list.version', { version: '0.13.10' }), /0\.13\.10/);
    const both = t('list.versionMismatch', { version: '0.13.9', host: '0.13.10' });
    assert.match(both, /0\.13\.9/);
    assert.match(both, /0\.13\.10/);
  }
});
