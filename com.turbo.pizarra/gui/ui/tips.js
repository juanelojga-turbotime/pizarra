// First-use tips (whiteboard-frontend.md, section 19; product 6.13; mockup
// Workshop.dc.html; spec #178, part D): three Popovers the first time a board
// opens, each pointing at what it is about: add a sticky (the sticky tool),
// move around (the hand tool), ask your Pana (the board's name). "Next" goes
// on, "Got it" or Escape closes them all. A viewer gets "move around" only.
// Each tip counts as seen as soon as it shows, and is remembered by itself in
// this browser: localStorage, key whiteboard.tips.v1, a list of tip ids, the
// only thing Whiteboard keeps in the browser. Never on a phone.
// A fourth tip, on how to vote, shows by itself the first time I am in a
// voting round (VOTE_TIP, #169), once per browser, under the same key.
import { h, newId } from './dom.js';
import { keyOfTool, isMac } from './help.js';

export const TIPS_KEY = 'whiteboard.tips.v1';
// The trick was called Pizarra: a browser that closed the tips then keeps them closed.
export const OLD_TIPS_KEY = 'pizarra.tips.v1';

export const TIPS = [
  { id: 'sticky', title: 'tips.stickyTitle', text: 'tips.stickyText', role: 'editor', key: keyOfTool('sticky') },
  { id: 'move', title: 'tips.moveTitle', text: 'tips.moveText', role: 'viewer' },
  { id: 'pana', title: 'tips.panaTitle', text: 'tips.panaText', role: 'editor' },
];
const ALL = TIPS.map((tip) => tip.id);
// The voting tip (#169): one line, no title, pointing at the Vote button.
export const VOTE_TIP = { id: 'vote', title: null, text: 'tips.vote', role: 'viewer' };
// Every tip id the seen list may keep. The old "done" means the first three:
// the voting tip came later, so it still shows once.
const KNOWN = [...ALL, VOTE_TIP.id];

// Whether the voting tip is still to show in this browser. No DOM.
export function voteTipDue(seen = []) {
  return !new Set(seen).has(VOTE_TIP.id);
}

const RANK = { viewer: 1, editor: 2, owner: 3, admin: 4, host: 4 };

// The tips to show a role, less those already seen (a Set or list of ids).
// No DOM: tests import it.
export function tipsFor(role, seen = []) {
  const done = new Set(seen);
  return TIPS.filter((tip) => (RANK[role] || 0) >= RANK[tip.role] && !done.has(tip.id));
}

// A tip's words: the modifier key by platform (⌘ on macOS, Ctrl elsewhere)
// and the open board's name. No DOM.
export function tipText(t, tip, { mac = false, board = '' } = {}) {
  return t(tip.text, { mod: mac ? '⌘' : 'Ctrl', board });
}

// A tip's text in parts: strings, and {kbd} where the text says {key}, so the
// key shows in a key cap as in the hint on an empty board (issue #45). No DOM.
export function tipParts(text, key) {
  if (!key) return [text];
  return text.split('{key}').flatMap((part, i) => (i ? [{ kbd: key }, part] : [part])).filter((p) => p !== '');
}

// The ids of the tips seen in this browser, as a Set. The old value `done`,
// and anything under the old key, mean every tip was seen. localStorage may be
// closed to the frame: then nothing is seen and the tips show on each visit.
function parse(raw) {
  if (raw == null) return null;
  if (raw === 'done') return ALL;
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((id) => KNOWN.includes(id)) : [];
  } catch { return []; }
}
export function seenTips(store = globalThis.localStorage) {
  let now; let old;
  try {
    now = parse(store?.getItem(TIPS_KEY));
    old = now ? null : parse(store?.getItem(OLD_TIPS_KEY));
  } catch { return new Set(); }
  if (now) return new Set(now);
  if (!old) return new Set();
  // Seen under the old key: move it if the store lets us, seen either way.
  try {
    store.setItem(TIPS_KEY, JSON.stringify(ALL));
    store.removeItem(OLD_TIPS_KEY);
  } catch { /* not moved: the old key still says done */ }
  return new Set(ALL);
}

// Adds ids to the seen list and keeps it. Answers the new Set.
export function markTipsSeen(ids, store = globalThis.localStorage) {
  const seen = seenTips(store);
  ids.forEach((id) => seen.add(id));
  try { store?.setItem(TIPS_KEY, JSON.stringify(KNOWN.filter((id) => seen.has(id)))); } catch { /* not kept */ }
  return seen;
}

// showTips({t, role, board, anchor(tipId) -> element}) -> {close()}. Shows the
// first tip at once, if any is due. `board` is the open board's name. `store`
// and `mac` are for tests. `only` shows just those tips instead (the voting
// tip), if not seen yet.
export function showTips({ t, role, board = '', anchor, store = globalThis.localStorage, mac = isMac(), only = null }) {
  const seen = seenTips(store);
  const due = only ? only.filter((tip) => !seen.has(tip.id)) : tipsFor(role, seen);
  const list = due.filter((tip) => anchor(tip.id));
  let i = 0;
  let pop = null;

  function close(done) {
    pop?.hidePopover?.();
    pop?.remove();
    pop = null;
    window.removeEventListener('resize', place);
    // "Got it" and Escape close the rest: they count as seen too.
    if (done) markTipsSeen(list.map((tip) => tip.id), store);
  }
  function place() {
    const a = pop && anchor(list[i].id);
    if (a) window.PanaPopover?.place(pop, a);
  }

  function show() {
    close(false);
    const tip = list[i];
    markTipsSeen([tip.id], store); // seen as soon as it shows (spec #178)
    const last = i === list.length - 1;
    const titleId = newId('tip');
    const got = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm' }, t('tips.gotIt'));
    got.addEventListener('click', () => close(true));
    const next = last ? null : h('button', { type: 'button', className: 'pana-button pana-button--primary pana-button--sm' }, t('tips.next'));
    next?.addEventListener('click', () => { i += 1; show(); next.blur(); });
    pop = h('div', { className: 'pana-popover board-tip', role: 'dialog', 'aria-labelledby': titleId,
      popover: 'manual', 'data-placement': 'above', 'data-alignment': 'center', 'data-tip': tip.id },
    only ? null : h('p', { className: 'board-tip__count' }, t('tips.count', { n: i + 1, of: list.length })),
    tip.title ? h('p', { className: 'board-tip__title', id: titleId }, t(tip.title)) : null,
    h('p', { className: 'board-tip__text', id: tip.title ? null : titleId }, tipParts(tipText(t, tip, { mac, board }), tip.key).map((p) => (typeof p === 'string' ? p : h('kbd', {}, p.kbd)))),
    h('div', { className: 'board-tip__actions' }, got, next));
    pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(true); } });
    document.body.append(pop);
    pop.showPopover?.();
    place();
    window.addEventListener('resize', place);
  }

  if (list.length) show();
  return { close: () => close(false), open: () => !!pop };
}
