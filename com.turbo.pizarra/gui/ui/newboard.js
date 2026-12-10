// New board (whiteboard-frontend.md, section 15; step 17). Everyone: a name,
// and a Group Selector set to "No group" each time it opens, then every Group
// by name, so a new board is private until someone shares it on purpose. Any
// Collaborator may pick any Group. Templates left the MVP, and the dialog
// points to Pana for a ready layout.
import { h, newId } from './dom.js';
import { askName } from './panel.js';
import { toastError } from './notices.js';
import { icon } from '../icons.js';
import { MAX_NAME } from '../limits.js';

// The Group Selector's entries: "No group" (value '') first, then every Group
// from list_boards' `groups`, by name. No DOM: tests import it.
export function groupChoices(t, groups = []) {
  const sorted = [...groups].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return [{ value: '', label: t('group.none') }, ...sorted.map((g) => ({ value: g.id, label: g.name }))];
}

// The Group Selector: the design system's Selector, or a plain select when it
// is missing. Its list is a layer the design system opens in <body>, which the
// modal panel makes inert, so `attach(panel)` moves it into the panel.
function groupSelector(t, choices, value, onChange) {
  const id = newId('newboard-group');
  const label = h('div', { className: 'pana-field__labels' },
    h('label', { className: 'pana-field__label', for: id }, t('newboard.group')));
  if (!window.PanaSelector?.attach) {
    const select = h('select', { id }, choices.map((c) => h('option', { value: c.value, selected: c.value === value }, c.label)));
    select.addEventListener('change', () => onChange(select.value));
    return { el: h('div', { className: 'pana-field newboard-group' }, label, select), attach() {} };
  }
  const button = h('button', { id, className: 'pana-selector__value', type: 'button', role: 'combobox' },
    h('span', {}, choices.find((c) => c.value === value)?.label || ''));
  const el = h('div', { className: 'pana-field newboard-group' }, label,
    h('div', { className: 'pana-selector' }, button, icon('arrow-down-01', 'pana-icon pana-icon--sm pana-icon--secondary')));
  return {
    el,
    attach(panel) {
      const control = window.PanaSelector.attach(button, choices, value, onChange);
      if (control?.el) panel.el.append(control.el);
    },
  };
}

// `groups`: every Group from list_boards. `onRefused`: the picked Group was
// deleted since the list loaded (`not_found`). The list reloads behind the
// panel, so the Selector loses it.
export function openNewBoard({ t, api, groups = [], onCreated, onRefused }) {
  let groupId = '';
  const picker = groupSelector(t, groupChoices(t, groups), groupId, (value) => { groupId = value || ''; });
  const panel = askName({
    t,
    title: t('newboard.title'),
    label: t('newboard.name'),
    value: t('newboard.defaultName'),
    submitLabel: t('newboard.create'),
    helper: t('newboard.askPana'),
    maxLength: MAX_NAME,
    extra: picker.el,
    async onSubmit(name) {
      const reply = await api.createBoard(name, groupId);
      onCreated(reply.board);
    },
    onError: (err) => {
      toastError(t, err);
      if (err && err.code === 'not_found' && groupId) onRefused?.();
    },
  });
  picker.attach(panel);
  return panel;
}

export function openRename({ t, api, board, onRenamed }) {
  return askName({
    t,
    title: t('rename.title'),
    label: t('newboard.name'),
    value: board.name,
    submitLabel: t('rename.save'),
    maxLength: MAX_NAME,
    async onSubmit(name) {
      const reply = await api.renameBoard(board.id, name);
      onRenamed(reply.board);
    },
    onError: (err) => toastError(t, err),
  });
}
