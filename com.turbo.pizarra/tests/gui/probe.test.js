import { test } from 'node:test';
import assert from 'node:assert/strict';
import { payloadStops } from '../../gui/probe.js';

const ok = (chars) => ({ chars, ok: true });
const bad = (chars, error, http) => ({ chars, ok: false, error, http });

test('payload: all through, nothing to narrow', () => {
  assert.equal(payloadStops([ok(1024), ok(2048)]), false);
});

test('payload: a size refusal is an edge to narrow, whatever the status', () => {
  assert.equal(payloadStops([ok(1024), bad(2048, 'too_large', 413)]), false);
  assert.equal(payloadStops([ok(1024), bad(2048, 'server_error', 500)]), false);
  assert.equal(payloadStops([ok(1024), bad(2048, 'bad_request', 400)]), false);
});

test('payload: stops when nothing got through or a failure is not about size', () => {
  assert.equal(payloadStops([bad(1024, 'bad_request', 404), bad(2048, 'bad_request', 404)]), true);
  assert.equal(payloadStops([ok(1024), bad(2048, 'offline', null)]), true);
  assert.equal(payloadStops([ok(1024), bad(2048, 'share_ended', 410)]), true);
});
