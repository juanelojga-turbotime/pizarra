// First-use tips (whiteboard-frontend.md, section 19; product 6.13; mockup
// Workshop.dc.html): three Popovers the first time a board opens, each pointing
// at what it is about: add a sticky (the sticky tool), move around (the hand
// tool), ask your Pana (the board's name). "Next" goes on, "Got it" closes them
// all. A viewer gets "move around" only. Once closed, they never show again in
// this browser: localStorage, key whiteboard.tips.v1, the only thing Whiteboard keeps
// in the browser. Never on a phone.
import { h, newId } from './dom.js';
import { keyOfTool } from './help.js';

export const TIPS_KEY = 'whiteboard.tips.v1';
// The trick was called Pizarra: a browser that closed the tips then keeps them closed.
export const OLD_TIPS_KEY = 'pizarra.tips.v1';

export const TIPS = [
  { id: 'sticky', title: 'tips.stickyTitle', text: 'tips.stickyText', role: 'editor', key: keyOfTool('sticky') },
  { id: 'move', title: 'tips.moveTitle', text: 'tips.moveText', role: 'viewer' },
  { id: 'pana', title: 'tips.panaTitle', text: 'tips.panaText', role: 'editor' },
];

const RANK = { viewer: 1, editor: 2, owner: 3, group_manager: 3, admin: 4 };

// The tips to show a role: none once they have been closed. No DOM: tests import it.
export function tipsFor(role, seen) {
  if (seen) return [];
  return TIPS.filter((tip) => (RANK[role] || 0) >= RANK[tip.role]);
}

// A tip's text in parts: strings, and {kbd} where the text says {key}, so the
// key shows in a key cap as in the hint on an empty board (issue #45). No DOM.
export function tipParts(text, key) {
  if (!key) return [text];
  return text.split('{key}').flatMap((part, i) => (i ? [{ kbd: key }, part] : [part])).filter((p) => p !== '');
}

// localStorage may be closed to the frame: then the tips show on each visit.
export function tipsSeen(store = globalThis.localStorage) {
  try {
    if (store?.getItem(TIPS_KEY) === 'done') return true;
    if (store?.getItem(OLD_TIPS_KEY) !== 'done') return false;
  } catch { return false; }
  // Seen under the old key: move it if the store lets us, seen either way.
  try {
    store.setItem(TIPS_KEY, 'done');
    store.removeItem(OLD_TIPS_KEY);
  } catch { /* not moved: the old key still says done */ }
  return true;
}
function markSeen(store = globalThis.localStorage) {
  try { store?.setItem(TIPS_KEY, 'done'); } catch { /* not kept */ }
}

// showTips({t, role, anchor(tipId) -> element}) -> {close()}. Shows the first
// tip at once, if any is due.
export function showTips({ t, role, anchor }) {
  const list = tipsFor(role, tipsSeen()).filter((tip) => anchor(tip.id));
  let i = 0;
  let pop = null;

  function close(done) {
    pop?.hidePopover?.();
    pop?.remove();
    pop = null;
    window.removeEventListener('resize', place);
    if (done) markSeen();
  }
  function place() {
    const a = pop && anchor(list[i].id);
    if (a) window.PanaPopover?.place(pop, a);
  }

  function show() {
    close(false);
    const tip = list[i];
    const last = i === list.length - 1;
    const titleId = newId('tip');
    const got = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm' }, t('tips.gotIt'));
    got.addEventListener('click', () => close(true));
    const next = last ? null : h('button', { type: 'button', className: 'pana-button pana-button--primary pana-button--sm' }, t('tips.next'));
    next?.addEventListener('click', () => { i += 1; show(); next.blur(); });
    pop = h('div', { className: 'pana-popover board-tip', role: 'dialog', 'aria-labelledby': titleId,
      popover: 'manual', 'data-placement': 'above', 'data-alignment': 'center', 'data-tip': tip.id },
    h('p', { className: 'board-tip__count' }, t('tips.count', { n: i + 1, of: list.length })),
    h('p', { className: 'board-tip__title', id: titleId }, t(tip.title)),
    h('p', { className: 'board-tip__text' }, tipParts(t(tip.text), tip.key).map((p) => (typeof p === 'string' ? p : h('kbd', {}, p.kbd)))),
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
