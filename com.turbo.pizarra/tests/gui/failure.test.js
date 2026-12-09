// UAT fixes of 0.12.9: what a screen says when it cannot load (issue #40), and
// the confirm dialog's focus in Pana's cross-origin frame (issue #39).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadFailure } from '../../gui/ui/notices.js';
import en from '../../gui/strings/en.js';
import es from '../../gui/strings/es.js';

test('no Pana session (401) has its own text and no Try again', () => {
  assert.deepEqual(loadFailure({ code: 'no_session' }, 'list.offline'), { key: 'error.no_session', retry: false });
  assert.equal(en['error.no_session'], 'Open Whiteboard from your Pana.');
  assert.ok(es['error.no_session']);
});

test('other failures keep their text and Try again', () => {
  assert.deepEqual(loadFailure({ code: 'offline' }, 'list.offline'), { key: 'list.offline', retry: true });
  assert.deepEqual(loadFailure({ code: 'offline' }, 'error.offline'), { key: 'error.offline', retry: true });
  for (const err of [{ code: 'server_error' }, { code: 'internal' }, { code: 'bad_request' }, null]) {
    assert.deepEqual(loadFailure(err, 'list.offline'), { key: 'error.internal', retry: true });
  }
});

test('the confirm dialog focuses Cancel by hand, not by autofocus alone', () => {
  const src = readFileSync(new URL('../../gui/ui/confirm.js', import.meta.url), 'utf8');
  assert.match(src, /cancel\.focus\(\)/);
  assert.doesNotMatch(src, /autofocus:/);
});
