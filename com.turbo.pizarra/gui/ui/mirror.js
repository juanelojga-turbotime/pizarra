// The hidden list (whiteboard-frontend.md, section 18; product 6.12): a visually
// hidden region, named after the board, that mirrors the elements in view as a
// list of buttons, top to bottom and then left to right, at most MIRROR_MAX.
// A screen reader, the keyboard and Pana's screen read (mano-trick-context)
// all see it; none of them can see the canvas. Tab from the toolbar reaches
// it. Focusing an item selects its element and rings it on the canvas; Enter
// opens its editor (for those who can edit); Delete deletes it. It is brought
// up to date at most every MIRROR_MS, and only when what is in view changed.
import { h } from './dom.js';
import { MIRROR_MAX, MIRROR_MS } from '../limits.js';
import { textOf } from '../text/model.js';

const oneLine = (s) => String(s || '').split('\n').map((p) => p.trim()).filter(Boolean).join(' / ');

// What the list holds: the elements in reading order, at most MIRROR_MAX.
// No DOM: tests import it.
export function mirrorOrder(els) {
  return [...els].sort((a, b) => (a.y - b.y) || (a.x - b.x) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, MIRROR_MAX);
}

// The words for one element: its type, its text, its author, the section it
// sits in. ctx: {author(el) -> name or '', sectionOf(el) -> section or null,
// get(id) -> element}. No DOM: tests import it.
export function mirrorName(t, el, ctx) {
  const parts = [];
  if (el.type === 'section') {
    parts.push(t('mirror.section', { name: el.name || t('section.untitled') }));
  } else if (el.type === 'table') {
    parts.push(t('mirror.table', { rows: el.row_ids.length, cols: el.col_ids.length }));
  } else if (el.type === 'arrow') {
    const end = (id) => {
      const other = id && ctx.get(id);
      if (!other) return t('mirror.freeEnd');
      if (other.type === 'section') return other.name || t('section.untitled');
      const s = other.type === 'table' ? '' : oneLine(textOf(other.text));
      return s ? (s.length > 60 ? `${s.slice(0, 57)}…` : s) : t(`mirror.type.${other.type}`);
    };
    parts.push(t('mirror.arrow', { from: end(el.from_id), to: end(el.to_id) }));
    const label = oneLine(textOf(el.label));
    if (label) parts.push(t('mirror.arrowLabel', { text: label }));
  } else {
    const text = oneLine(textOf(el.text));
    parts.push(text ? t('mirror.withText', { type: t(`mirror.type.${el.type}`), text }) : t(`mirror.type.${el.type}`));
  }
  const who = el.type === 'sticky' && el.show_author !== false ? ctx.author(el) : '';
  if (who) parts.push(t('mirror.by', { name: who }));
  const sec = el.type !== 'section' && ctx.sectionOf(el);
  if (sec) parts.push(t('mirror.in', { name: sec.name || t('section.untitled') }));
  if (el.locked) parts.push(t('mirror.locked'));
  return parts.join(', ');
}

// makeMirror({t, list() -> elements in view, name(el) -> words, onFocus(id),
// onEdit(id), onDelete(id), onBlur()}) -> {el, update(), setLabel(name), destroy()}
export function makeMirror({ t, list, name, onFocus, onEdit, onDelete, onBlur }) {
  const ul = h('ul', { className: 'mirror__list' });
  const el = h('div', { className: 'mirror pana-visually-hidden', role: 'region', 'aria-label': t('mirror.label', { name: '' }) },
    h('p', { className: 'mirror__hint' }, t('mirror.hint')), ul);
  let last = '';
  let timer = 0;
  let due = 0;
  const items = new Map(); // id -> li

  function render() {
    timer = 0;
    due = Date.now();
    const els = mirrorOrder(list());
    const named = els.map((x) => [x.id, name(x)]);
    const sig = JSON.stringify(named);
    if (sig === last) return;
    last = sig;
    const keep = new Set();
    const next = [];
    for (const [id, words] of named) {
      keep.add(id);
      let li = items.get(id);
      if (!li) {
        const b = h('button', { type: 'button', className: 'mirror__item', 'data-id': id });
        b.addEventListener('focus', () => onFocus(id));
        b.addEventListener('blur', () => onBlur());
        b.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); onEdit(id); }
          else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onDelete(id); }
        });
        li = h('li', {}, b);
        items.set(id, li);
      }
      const b = li.firstChild;
      if (b.textContent !== words) b.textContent = words;
      next.push(li);
    }
    for (const [id, li] of items) if (!keep.has(id)) { li.remove(); items.delete(id); }
    // Re-ordering moves the nodes; a focused button keeps its focus.
    next.forEach((li, i) => { if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null); });
  }

  return {
    el,
    // What is in view changed (the camera, or an element): at most every MIRROR_MS.
    update() {
      if (timer) return;
      timer = setTimeout(render, Math.max(0, due + MIRROR_MS - Date.now()));
    },
    setLabel(boardName) { el.setAttribute('aria-label', t('mirror.label', { name: boardName })); },
    destroy() { clearTimeout(timer); timer = 0; },
  };
}
