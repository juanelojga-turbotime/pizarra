// Review fixes, 10 Dec 2026: the saved language is cached only from a real
// answer, and the "closing in" countdown of a round everyone has voted in
// ticks in place instead of rebuilding the vote bar on every poll.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savedLanguage, cacheLanguage, cachedLanguage } from '../../gui/app.js';
import { makeVoting } from '../../gui/ui/vote.js';

const store = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test('savedLanguage: a language, none set, or unknown', async () => {
  assert.equal(await savedLanguage({ getLanguage: async () => ({ lang: 'es' }) }), 'es');
  assert.equal(await savedLanguage({ getLanguage: async () => ({ lang: null }) }), null);
  assert.equal(await savedLanguage({ getLanguage: async () => { throw new Error('unknown call'); } }), undefined);
  assert.equal(await savedLanguage({ getLanguage: () => new Promise(() => {}) }, 10), undefined, 'no answer in time');
});

test('cacheLanguage keeps only a real answer', () => {
  const s = store();
  cacheLanguage('pt', s);
  assert.equal(cachedLanguage(s), 'pt');
  cacheLanguage(undefined, s);
  assert.equal(cachedLanguage(s), 'pt', 'a timeout or an error leaves the cache alone');
  cacheLanguage(null, s);
  assert.equal(cachedLanguage(s), 'none');
});

// Just enough DOM for h(): makeVoting builds its button when it is made.
function fakeElement() {
  return {
    style: { setProperty() {} }, className: '', textContent: '',
    setAttribute() {}, addEventListener() {}, append() {}, appendChild() {},
  };
}

test('a new closing_in on each poll does not rebuild the vote bar', () => {
  globalThis.document ??= { createElement: fakeElement, createTextNode: (t) => ({ textContent: t }) };
  let changes = 0;
  const voting = makeVoting({
    t: (k) => k, api: {}, boardId: 'B', canEdit: () => true, readOnly: true,
    onMode: () => {}, onChange: () => { changes += 1; },
  });
  const round = (closing) => ({ vote: { id: 'R', prompt: 'P', votes_each: 1, mine: {}, left: 0, ends_in: null, closing_in: closing } });
  voting.fromReply(round(null));
  const before = changes;
  voting.fromReply(round(9));
  assert.equal(changes, before + 1, 'the round starting to close shows once');
  const closing = changes;
  voting.fromReply(round(8));
  voting.fromReply(round(7));
  assert.equal(changes, closing, 'later polls only move the countdown');
  voting.fromReply({ vote: { id: 'R', prompt: 'P', ended: true, totals: {} } }); // stops the tick
});
