// People, the Host's own screen (whiteboard-frontend.md, section 15; step 17).
// Dialog or BottomSheet from the More menu of the board list, the Host only.
// Each later step swaps the body and the footer, never a Dialog on top
// (issue #184): the header names the step, with a back arrow after the list.
// - the list: the three sharing steps, then "People (n)": the Host's row first
//   ("Host · you", Rename only), then one row per person: name, the email as a
//   second line (the one place the email shows, to tell two people apart), the
//   person's Groups as small Badges, an "Admin" Badge, "Hasn't opened
//   Whiteboard" with a share hint, and a Dropdown with Rename (a name field in
//   the row), Make Admin or Remove Admin, and Remove from Whiteboard (asks
//   first, as a step of the same Dialog).
// - "Groups": the body is swapped for the Groups view (ui/groups.js).
// There is no "Add from Circle" step: people join on their first visit, or when
// someone picks them from the Circle for a board or a Group.
// Calls name people by their person id. Nobody types an email.
import { h, spinner } from './dom.js';
import { icon } from '../icons.js';
import { initial } from '../format.js';
import { openPanel } from './panel.js';
import { confirmStep, nameForm } from './steps.js';
import { toast, toastError } from './notices.js';
import { MAX_DISPLAY_NAME } from '../limits.js';
import { openGroupsView } from './groups.js';
import { baseColor } from '../colors.js';

function avatar(name, key, color) {
  const c = color || (key ? baseColor(key) : '');
  const tint = c ? ` board-who__avatar board-who__avatar--${c}` : '';
  return h('span', { className: `pana-avatar pana-avatar--sm${tint}`, 'aria-hidden': 'true' },
    h('span', { className: 'pana-avatar__initials' }, initial(name)));
}

// Whether the People dialog is offered: the Host only, never on a phone.
// No DOM: tests import it.
export function showsPeople(data, { phone = false } = {}) {
  return !phone && !!data?.is_host;
}

// The Dropdown of a person's row. No DOM: tests import it.
export function personMenuItems(t, person) {
  return [
    { label: t('people.rename'), value: 'rename' },
    person.admin ? { label: t('people.removeAdmin'), value: 'unadmin' } : { label: t('people.makeAdmin'), value: 'admin' },
    { type: 'divider' },
    { label: t('people.removeFromWb'), value: 'remove', destructive: true },
  ];
}

// The question before "Remove from Whiteboard": it says how many boards move
// to the Host, from list_people's `owned` (Trash included, the number
// remove_person answers; issue #185). No DOM: tests import it.
export function removeText(t, person) {
  const b = Number(person?.owned) || 0;
  const owns = b === 0 ? t('people.removeOwnsNone')
    : b === 1 ? t('people.removeOwnsOne') : t('people.removeOwns', { b });
  return t('people.removeConfirm', { owns });
}

// The Dropdown of the Host's own row: Rename only.
export function hostMenuItems(t) {
  return [{ label: t('people.rename'), value: 'rename' }];
}

// The sharing steps at the top of the list. No DOM: tests import it.
export function shareSteps(t) {
  return [t('people.step1'), t('people.step2'), t('people.step3')];
}

// The Groups each person is in, as names by Group name: {personId: [name]}.
// From each person's `groups` (Group ids, list_people for the Host), named
// from list_groups; a person without `groups` is looked up in the Groups'
// people. No DOM: tests import it.
export function groupsByPerson(people, groups) {
  const byId = new Map((groups || []).map((g) => [g.id, g]));
  const out = {};
  const sort = (names) => names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  for (const p of people || []) {
    let names;
    if (Array.isArray(p.groups)) names = p.groups.map((id) => byId.get(id)?.name).filter(Boolean);
    else names = (groups || []).filter((g) => (g.people || []).some((x) => x.id === p.id)).map((g) => g.name);
    if (names.length) out[p.id] = sort(names);
  }
  return out;
}

// The row's second line: the email, with a share hint when the person has not
// opened Whiteboard yet. No DOM: tests import it.
export function personLine(t, p) {
  if (p.joined) return p.email || '';
  return p.email ? t('people.notOpenedHint', { email: p.email }) : '';
}

// hostName: list_boards' `admin_name`. onChanged: the Host's name, a person or
// a Group changed (the board list shows all three).
export function openPeople({ t, api, hostName = '', onChanged }) {
  const nameOf = (p) => p.display_name || t('members.noName');
  const body = h('div', { className: 'people' });
  const groupsBtn = h('button', { type: 'button', className: 'pana-button pana-button--secondary people-groups' },
    icon('user-group', 'pana-icon pana-icon--sm'), t('people.groups'));
  const panel = openPanel({ title: t('people.title'), body, footer: [groupsBtn], t, form: false, width: 560,
    height: 'fixed' });
  const footer = groupsBtn.parentElement;
  let people = [];
  let groupsOf = {};
  let layers = [];
  let name = hostName || '';
  let step = 'list'; // 'list', 'confirm' (a question in the list's place) or 'groups'
  let editing = null; // the row whose name field is open: 'host' or a person id
  let groupsView = null;
  let closed = false; // closed after host_only: nothing more is drawn or loaded

  // host_only: no longer the Host (an old tab): People closes, the list reloads.
  function failed(err) {
    if (closed) return;
    toastError(t, err);
    if (err?.code === 'host_only') { closed = true; panel.close?.(); onChanged?.(); }
  }

  function clearLayers() {
    for (const layer of layers) layer.remove();
    layers = [];
  }

  async function load() {
    try {
      const [list, reply] = await Promise.all([api.listPeople(),
        api.listGroups().catch(() => ({ groups: [] }))]); // the badges are a help, not a must
      people = list.people || [];
      groupsOf = groupsByPerson(people, reply.groups || []);
      if (step === 'list' && editing === null) render(); // never under an open name field
    } catch (err) {
      failed(err);
    }
  }

  // Back to the list after a step in its place (a question, a name field).
  function backToList(focusSel) {
    step = 'list';
    editing = null;
    delete panel.el.dataset.purpose; // People is no form: a click on the scrim closes it again
    panel.setTitle(t('people.title'));
    panel.setBack(null);
    footer.replaceChildren(groupsBtn);
    render();
    if (focusSel) body.querySelector(focusSel)?.focus();
  }

  // Rename: a name field in the row itself, never a Dialog on top (issue #184).
  function renameHost() {
    editing = 'host';
    render();
  }

  function rename(p) {
    editing = p.id;
    render();
  }

  function renameForm(row, { value, label, helper, save, after }) {
    return h('li', { className: 'pana-list__item steps-name-row', 'data-row': row },
      nameForm({ t, panel, label, value, maxLength: MAX_DISPLAY_NAME, submitLabel: t('common.save'),
        helper, save, failed,
        onDone: (saved) => {
          editing = null;
          if (saved) after?.();
          // A slow save must not draw the list over Groups or a question.
          if (closed || step !== 'list') return;
          render();
          body.querySelector(`[data-row="${row}"] .people-more`)?.focus();
        } }));
  }

  async function setAdmin(p, on) {
    try {
      await api.setAdmin(p.id, on);
      toast(t(on ? 'people.nowAdmin' : 'people.noLongerAdmin', { name: nameOf(p) }));
    } catch (err) {
      failed(err);
    }
    await load();
  }

  // "Remove from Whiteboard" asks first, as a step in the list's place.
  async function remove(p) {
    const who = nameOf(p);
    step = 'confirm';
    clearLayers();
    const yes = await confirmStep({ t, panel, body, footer, title: t('people.removeTitle', { name: who }),
      text: removeText(t, p), confirmLabel: t('people.removeFromWb') });
    if (!yes) { backToList(`[data-row="${p.id}"] .people-more`); return; }
    try {
      await api.removePerson(p.id);
      people = people.filter((x) => x.id !== p.id); // not drawn again before the reload
      toast(t('people.removed', { name: who }));
      onChanged?.();
    } catch (err) {
      failed(err);
    }
    if (closed || step !== 'confirm') return; // closed meanwhile (host_only)
    backToList();
    groupsBtn.focus();
    await load();
  }

  function moreButton(label, items, onPick) {
    const more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button people-more',
      'aria-label': label }, icon('more-horizontal', 'pana-icon pana-icon--sm'));
    const menu = window.PanaMenu?.attach(more, items, onPick, { align: 'end' });
    if (menu?.el) { panel.el.append(menu.el); layers.push(menu.el); }
    return more;
  }

  // The Host's row: always first, "Host · you", Rename only.
  function hostRow() {
    if (editing === 'host') {
      return renameForm('host', { value: name, label: t('people.name'), helper: t('people.adminHelp'),
        async save(value) {
          await api.setAdminName(value);
          name = value;
          toast(t('members.nameSaved'));
          onChanged?.();
        } });
    }
    const title = name
      ? h('span', { className: 'pana-list__title' }, name)
      : h('span', { className: 'pana-list__title' },
        h('button', { type: 'button', className: 'pana-link people-admin__add' }, t('people.addYourName')));
    title.querySelector('button')?.addEventListener('click', renameHost);
    return h('li', { className: 'pana-list__item people-admin', 'data-row': 'host' },
      h('span', { className: 'pana-list__start' }, avatar(name || t('members.adminNoName'), 'admin')),
      h('span', { className: 'pana-list__content' }, title,
        h('span', { className: 'pana-list__description' }, t('people.adminHelp'))),
      h('span', { className: 'pana-list__end members-row__end' },
        h('span', { className: 'pana-badge pana-badge--purple pana-badge--sm' }, t('people.hostYou')),
        moreButton(t('members.moreFor', { name: name || t('people.you') }), hostMenuItems(t), renameHost)));
  }

  // A line of small Badges under the email: "Hasn't opened Whiteboard" first,
  // then the person's Groups. Not in the row's end, where it squeezed the
  // email onto three lines in a narrow panel (issue #184, item 20).
  function badgeLine(p, names) {
    const badges = [];
    if (!p.joined) badges.push(h('span', { className: 'pana-badge pana-badge--sm people-not-joined' }, t('people.notJoined')));
    for (const n of names || []) badges.push(h('span', { className: 'pana-badge pana-badge--sm' }, n));
    return badges.length ? h('span', { className: 'people-group-badges' }, badges) : null;
  }

  function row(p) {
    const who = nameOf(p);
    if (editing === p.id) {
      return renameForm(p.id, { value: p.display_name || '', label: t('people.renameLabel', { name: who }),
        save: (value) => api.setPerson(p.id, value),
        after: () => { load(); onChanged?.(); } });
    }
    const actions = { rename: () => rename(p), remove: () => remove(p),
      admin: () => setAdmin(p, true), unadmin: () => setAdmin(p, false) };
    const more = moreButton(t('members.moreFor', { name: who }), personMenuItems(t, p),
      (value) => actions[value]?.());
    const line = personLine(t, p);
    return h('li', { className: `pana-list__item members-row${p.joined ? '' : ' pana-list__item--wrap'}`,
      'data-row': p.id },
      h('span', { className: 'pana-list__start' }, avatar(who, null, p.color)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, who),
        line ? h('span', { className: 'pana-list__description' }, line) : null,
        badgeLine(p, groupsOf[p.id])),
      h('span', { className: 'pana-list__end members-row__end' },
        p.admin ? h('span', { className: 'pana-badge pana-badge--purple pana-badge--sm' }, t('people.adminBadge')) : null,
        more));
  }

  function render() {
    clearLayers();
    // replaceChildren writes a null child as the text "null": leave it out.
    body.replaceChildren(
      h('ol', { className: 'people-steps', 'aria-label': t('people.stepsLabel') },
        shareSteps(t).map((s) => h('li', {}, s))),
      h('div', {},
        h('h3', { className: 'members-heading' }, t('people.listTitle', { n: people.length })),
        h('ul', { className: 'pana-list pana-list--divided members-list', role: 'list', 'aria-label': t('people.title') },
          hostRow(), people.map(row)),
        ...(people.length ? [] : [h('p', { className: 'members-hint' }, t('people.empty'))])));
  }

  function showList() {
    groupsView?.leave();
    groupsView = null;
    delete panel.el.dataset.purpose;
    backToList();
    groupsBtn.focus();
    load();
  }

  // "Groups": the Groups view in the same body and footer (ui/groups.js).
  function showGroups() {
    groupsView?.leave();
    step = 'groups';
    clearLayers();
    groupsView = openGroupsView({ t, api, panel, body, footer,
      onBack: showList, onChanged: () => onChanged?.(), onFailed: failed });
  }

  groupsBtn.addEventListener('click', () => showGroups());
  body.append(h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
  load();
  return panel;
}
