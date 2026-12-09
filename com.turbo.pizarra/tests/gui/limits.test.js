// gui/limits.js must agree with backend/core/limits.py (whiteboard-frontend.md, section 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as limits from '../../gui/limits.js';

const py = readFileSync(new URL('../../backend/core/limits.py', import.meta.url), 'utf8');
const backend = Object.fromEntries([...py.matchAll(/^([A-Z_]+)\s*=\s*([0-9_.]+)/gm)].map(([, k, v]) => [k, Number(v.replace(/_/g, ''))]));

test('the back end has limits to compare', () => {
  assert.ok(Object.keys(backend).length >= 10);
});

test('every back-end limit is in limits.js with the same value', () => {
  for (const [name, value] of Object.entries(backend)) assert.equal(limits[name], value, name);
});
