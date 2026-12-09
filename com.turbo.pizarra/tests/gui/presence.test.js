import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { tintOf } from '../../gui/presence.js';

test('tintOf matches the host colour of a caller', () => {
  for (const id of ['', 'abc', 'caller-1', 'ñandú', 'z9']) {
    const py = execFileSync('python3', ['-c', 'import sys; sys.path.insert(0,"backend"); from core.presence import color_of; print(color_of(sys.argv[1]))', id]).toString().trim();
    assert.equal(tintOf(id), py, id);
  }
});
