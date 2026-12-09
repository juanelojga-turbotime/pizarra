// New board (whiteboard-frontend.md, section 15). A name, and the Group when
// the person is in more than one (issue #78). Templates left the MVP, and the
// dialog points to Pana for a ready layout. The admin and anyone in a Group.
import { h, newId } from './dom.js';
import { askName } from './panel.js';
import { toastError } from './notices.js';
import { icon } from '../icons.js';
import { MAX_NAME } from '../limits.js';

// The Group last picked in New board, for this tab only: the next New board
// starts on it. Whiteboard keeps nothing else in the browser for it.
let lastGroup = null;

// The Group New board starts on: the last one picked, while the person is
// still in it, else the first by name. Null with no Group (the admin on a host
// with none: the back end makes the starting Group). No DOM: tests import it.
export function presetGroup(groups, last = lastGroup) {
  if (last && groups.some((g) => g.id === last)) return last;
  return groups[0]?.id || null;
}

// For tests: forget the last pick.
export function forgetGroup() {
  lastGroup = null;
}

// The Group Selector: the design system's Selector, or a plain select when it
// is missing. Its list is a layer the design system opens in <body>, which the
// modal panel makes inert, so `attach(panel)` moves it into the panel.
function groupSelector(t, groups, value, onChange) {
  const id = newId('newboard-group');
  const label = h('div', { className: 'pana-field__labels' },
    h('label', { className: 'pana-field__label', for: id }, t('newboard.group')));
  if (!window.PanaSelector?.attach) {
    const select = h('select', { id }, groups.map((g) => h('option', { value: g.id, selected: g.id === value }, g.name)));
    select.addEventListener('change', () => onChange(select.value));
    return { el: h('div', { className: 'pana-field newboard-group' }, label, select), attach() {} };
  }
  const nameOf = (gid) => groups.find((g) => g.id === gid)?.name || '';
  const button = h('button', { id, className: 'pana-selector__value', type: 'button', role: 'combobox' },
    h('span', {}, nameOf(value)));
  const el = h('div', { className: 'pana-field newboard-group' }, label,
    h('div', { className: 'pana-selector' }, button, icon('arrow-down-01', 'pana-icon pana-icon--sm pana-icon--secondary')));
  return {
    el,
    attach(panel) {
      const control = window.PanaSelector.attach(button, groups.map((g) => ({ value: g.id, label: g.name })), value, onChange);
      if (control?.el) panel.el.append(control.el);
    },
  };
}

// `groups`: the caller's Groups from list_boards (every Group for the admin).
// `onRefused`: the person was taken out of the Group since the list loaded
// (`not_in_group`). The list reloads behind the panel, so the Group or the New
// board button goes (issue #64).
export function openNewBoard({ t, api, groups = [], onCreated, onRefused }) {
  let groupId = presetGroup(groups);
  const picker = groups.length > 1 ? groupSelector(t, groups, groupId, (value) => { groupId = value; }) : null;
  const panel = askName({
    t,
    title: t('newboard.title'),
    label: t('newboard.name'),
    value: t('newboard.defaultName'),
    submitLabel: t('newboard.create'),
    helper: t('newboard.askPana'),
    maxLength: MAX_NAME,
    extra: picker?.el,
    async onSubmit(name) {
      // Always the chosen Group: the back end's empty-id fallback is for Pana.
      const reply = await api.createBoard(name, groupId || '');
      if (groupId) lastGroup = groupId;
      onCreated(reply.board);
    },
    onError: (err) => {
      toastError(t, err);
      if (err && (err.code === 'not_in_group' || err.code === 'not_manager')) onRefused?.();
    },
  });
  picker?.attach(panel);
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
