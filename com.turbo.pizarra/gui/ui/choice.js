// The choice controls on the board (spec #178, part C): text size (Small,
// Medium, Large) and arrow style (Straight, Elbow). Each is a design system
// ToggleButtonGroup of small icon buttons, one per choice, with a Tooltip and
// the current choice pressed (`aria-pressed`). The group is one tab stop; the
// arrow keys move between its buttons (ButtonGroup's roving focus), Enter and
// Space press one. The options bar builds arrow style from here, and the text
// editor's formatting bar builds text size; a selected text box's options bar
// has no size (10 Dec 2026). Dialogs keep the SegmentedControl.
import { h } from './dom.js';
import { icon } from '../icons.js';

// Each kind: the group's name, its values in order, and each value's icon.
// Text size draws the same "T" at three icon sizes.
export const CHOICES = {
  size: {
    label: 'options.size',
    values: ['small', 'medium', 'large'],
    icons: { small: ['text', 'pana-icon pana-icon--xsm'], medium: ['text', 'pana-icon pana-icon--sm'], large: ['text', 'pana-icon'] },
  },
  // A table's (or its cells') text size: pills with a short text each.
  tsize: {
    label: 'options.tableSize',
    values: ['12', '14', '18', '24', '32'],
    texts: { 12: 'S', 14: 'M', 18: 'L', 24: 'XL', 32: '2XL' },
  },
  style: {
    label: 'options.style',
    values: ['straight', 'elbow'],
    icons: { straight: ['arrow-up-right-01', 'pana-icon pana-icon--sm'], elbow: ['arrow-elbow', 'pana-icon pana-icon--sm'] },
  },
};

// The strings of a choice: `size.small`, `style.elbow`, and so on. No DOM:
// tests import it.
export const choiceLabel = (t, kind, value) => t(`${kind}.${value}`);

// makeChoice({t, kind, current, pick, tip, keepFocus}) -> {el, set(value)}.
// pick(value) is called when a choice other than the current one is pressed;
// pressing the current one again keeps it pressed. tip(button, text) attaches
// the Tooltip (the options bar passes its own, so it can clear them).
// keepFocus: a pointer press does not take the focus (the formatting bar, so
// the editor keeps its caret and selection).
export function makeChoice({ t, kind, current = null, pick, tip = (b, text) => window.PanaTooltip?.attach(b, text), keepFocus = false }) {
  const spec = CHOICES[kind];
  let value = current;
  const buttons = spec.values.map((v) => {
    const name = choiceLabel(t, kind, v);
    const b = spec.texts
      ? h('button', {
        type: 'button', className: 'pana-button pana-toggle-button pana-button--sm board-choice__text',
        value: v, 'aria-label': name, 'aria-pressed': String(v === value),
      }, spec.texts[v])
      : h('button', {
        type: 'button', className: 'pana-button pana-toggle-button pana-icon-button pana-button--sm',
        value: v, 'aria-label': name, 'aria-pressed': String(v === value),
      }, icon(...spec.icons[v]));
    if (keepFocus) b.addEventListener('pointerdown', (e) => e.preventDefault());
    tip(b, name);
    return b;
  });
  const el = h('div', {
    className: 'pana-button-group pana-toggle-button-group board-choice', role: 'group',
    'aria-label': t(spec.label), 'data-type': 'single', 'data-choice': kind,
  }, buttons);
  window.PanaToggleButtonGroup?.attach(el);

  function set(next) {
    value = next;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.value === next));
  }
  el.addEventListener('pana-change', (e) => {
    const next = e.detail.value;
    if (!next || next === value) { set(value); return; } // the current one stays pressed
    set(next);
    pick(next);
  });
  return { el, set };
}
