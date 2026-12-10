import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { baseColor } from '../../gui/colors.js';

test('baseColor matches the host colour of a person', () => {
  for (const id of ['', 'abc', 'caller-1', 'ñandú', 'z9']) {
    const py = execFileSync('python3', ['-c', 'import sys; sys.path.insert(0,"backend"); from core.presence import color_of; print(color_of(sys.argv[1]))', id]).toString().trim();
    assert.equal(baseColor(id), py, id);
  }
});
