// People, the Host's own screen (whiteboard-frontend.md, section 15; step 17).
// Dialog or BottomSheet from the More menu of the board list, the Host only.
// Each later step swaps the body and the footer, never a Dialog on top:
// - the list: the three sharing steps, then "People (n)": the Host's row first
//   ("Host · you", Rename only), then one row per person: name, the email as a
//   second line (the one place the email shows, to tell two people apart), the
//   person's Groups as small Badges, an "Admin" Badge, "Hasn't opened
//   Whiteboard" with a share hint, and a Dropdown with Rename, Make Admin or
//   Remove Admin, and Remove from Whiteboard (asks first).
// - "Groups": the body is swapped for the Groups view (ui/groups.js).
// There is no "Add from Circle" step: people join on their first visit, or when
// someone picks them from the Circle for a board or a Group.
// Calls name people by their person id. Nobody types an email.
import { h, spinner } from './dom.js';
import { icon } from '../icons.js';
import { initials } from '../format.js';
import { askName, openPanel } from './panel.js';
import { confirmAction } from './confirm.js';
import { toast, toastError } from './notices.js';
import { MAX_DISPLAY_NAME } from '../limits.js';
import { openGroupsView } from './groups.js';
import { baseColor } from '../colors.js';

function avatar(name, key, color) {
  const c = color || (key ? baseColor(key) : '');
  const tint = c ? ` board-who__avatar board-who__avatar--${c}` : '';
  return h('span', { className: `pana-avatar pana-avatar--sm${tint}`, 'aria-hidden': 'true' },
    h('span', { className: 'pana-avatar__initials' }, initials(name)));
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
  const panel = openPanel({ title: t('people.title'), body, footer: [groupsBtn], t, form: false, width: 560 });
  const footer = groupsBtn.parentElement;
  let people = [];
  let groupsOf = {};
  let layers = [];
  let name = hostName || '';
  let step = 'list';
  let groupsView = null;

  // host_only: no longer the Host (an old tab): People closes, the list reloads.
  function failed(err) {
    toastError(t, err);
    if (err?.code === 'host_only') { panel.close?.(); onChanged?.(); }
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
      if (step === 'list') render();
    } catch (err) {
      failed(err);
    }
  }

  function renameHost() {
    askName({ t, title: t('people.adminNameTitle'), label: t('people.name'), value: name,
      submitLabel: t('common.save'), maxLength: MAX_DISPLAY_NAME, helper: t('people.adminHelp'),
      async onSubmit(value) {
        await api.setAdminName(value);
        name = value;
        toast(t('members.nameSaved'));
        onChanged?.();
        if (step === 'list') render();
      },
      onError: (err) => failed(err) });
  }

  function rename(p) {
    askName({ t, title: t('people.renameTitle'), label: t('people.name'), value: p.display_name,
      submitLabel: t('common.save'), maxLength: MAX_DISPLAY_NAME,
      async onSubmit(value) {
        await api.setPerson(p.id, value);
        await load();
        onChanged?.();
      },
      onError: (err) => failed(err) });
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

  async function remove(p) {
    const who = nameOf(p);
    const yes = await confirmAction({ t, title: t('people.removeTitle', { name: who }), text: t('people.removeConfirm'),
      confirmLabel: t('people.removeFromWb'), destructive: true });
    if (!yes) return;
    try {
      await api.removePerson(p.id);
      toast(t('people.removed', { name: who }));
      onChanged?.();
    } catch (err) {
      failed(err);
    }
    await load();
  }

  function moreButton(label, items, onPick) {
    const more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button',
      'aria-label': label }, icon('more-horizontal', 'pana-icon pana-icon--sm'));
    const menu = window.PanaMenu?.attach(more, items, onPick, { align: 'end' });
    if (menu?.el) { panel.el.append(menu.el); layers.push(menu.el); }
    return more;
  }

  // The Host's row: always first, "Host · you", Rename only.
  function hostRow() {
    const title = name
      ? h('span', { className: 'pana-list__title' }, name)
      : h('span', { className: 'pana-list__title' },
        h('button', { type: 'button', className: 'pana-link people-admin__add' }, t('people.addYourName')));
    title.querySelector('button')?.addEventListener('click', renameHost);
    return h('li', { className: 'pana-list__item people-admin' },
      h('span', { className: 'pana-list__start' }, avatar(name || t('members.adminNoName'), 'admin')),
      h('span', { className: 'pana-list__content' }, title,
        h('span', { className: 'pana-list__description' }, t('people.adminHelp'))),
      h('span', { className: 'pana-list__end members-row__end' },
        h('span', { className: 'pana-badge pana-badge--purple pana-badge--sm' }, t('people.hostYou')),
        moreButton(t('members.moreFor', { name: name || t('people.you') }), hostMenuItems(t), renameHost)));
  }

  // The person's Groups as small Badges.
  function groupBadges(names) {
    if (!names?.length) return null;
    return h('span', { className: 'people-group-badges' },
      names.map((n) => h('span', { className: 'pana-badge pana-badge--sm' }, n)));
  }

  function row(p) {
    const who = nameOf(p);
    const actions = { rename: () => rename(p), remove: () => remove(p),
      admin: () => setAdmin(p, true), unadmin: () => setAdmin(p, false) };
    const more = moreButton(t('members.moreFor', { name: who }), personMenuItems(t, p),
      (value) => actions[value]?.());
    const line = personLine(t, p);
    return h('li', { className: `pana-list__item members-row${p.joined ? '' : ' pana-list__item--wrap'}` },
      h('span', { className: 'pana-list__start' }, avatar(who, null, p.color)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, who),
        line ? h('span', { className: 'pana-list__description' }, line) : null,
        groupBadges(groupsOf[p.id])),
      h('span', { className: 'pana-list__end members-row__end' },
        p.admin ? h('span', { className: 'pana-badge pana-badge--purple pana-badge--sm' }, t('people.adminBadge')) : null,
        p.joined ? null : h('span', { className: 'pana-badge pana-badge--sm' }, t('people.notJoined')),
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
    step = 'list';
    delete panel.el.dataset.purpose;
    footer.replaceChildren(groupsBtn);
    render();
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
