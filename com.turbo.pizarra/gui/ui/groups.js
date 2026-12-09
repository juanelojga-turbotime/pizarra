// The Groups view inside People (whiteboard-frontend.md, section 15; issue #77).
// It swaps the People Dialog's body and footer, never a Dialog on top (issue #24):
// - Groups: a back Button ("People", the admin only), "Groups" and a List of the
//   Groups by name: name, "{n} people · {b} boards" and the managers. The admin
//   gets "New Group" in the footer and a Dropdown per Group with Rename and Delete.
// - One Group: a back Button ("Groups"), its name, its people (managers first,
//   with a Badge), a Dropdown per row, and "Add people" in the footer.
// - Add people: the People list minus those already in the Group, a search field,
//   a checkbox per person and one "Add" (one add_group_person).
// A Group manager sees only the Groups they manage: no "New Group", no Group
// menu, no "Make manager"; they may take out themself and people who are not
// managers (the back end checks the same).
import { h, newId, spinner } from './dom.js';
import { icon } from '../icons.js';
import { initials } from '../format.js';
import { textField } from './panel.js';
import { confirmAction } from './confirm.js';
import { errorText, toast, toastError } from './notices.js';
import { MAX_GROUP_NAME } from '../limits.js';

// The Groups a person sees here: all for the admin, the managed ones for anyone
// else. Sorted by name (list_groups already is; this keeps it so after a change).
export function visibleGroups(groups, isAdmin) {
  return (groups || []).filter((g) => isAdmin || g.manager)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

// The Dropdown on a Group row: the admin's only. Delete is disabled while the
// Group has boards. `boards` leaves Trash out, but the back end counts it, so
// group_not_empty can still come; it shows in a Toast.
export function groupMenuItems(t, group, isAdmin) {
  if (!isAdmin) return [];
  return [
    { label: t('groups.rename'), value: 'rename' },
    group.boards > 0
      ? { label: t('groups.deleteBlocked'), value: 'delete', disabled: true }
      : { label: t('groups.delete'), value: 'delete', destructive: true },
  ];
}

// Whether the caller may take this person out of the Group: the admin always; a
// Group manager on their own row and on rows that are not managers.
export function canRemoveFromGroup(person, { isAdmin, myId }) {
  if (isAdmin) return true;
  return !person.manager || (!!myId && person.id === myId);
}

// The Dropdown on a person row in a Group.
export function personMenuItems(t, person, ctx) {
  const items = [];
  if (ctx.isAdmin) {
    items.push(person.manager
      ? { label: t('groups.removeManager'), value: 'unmanager' }
      : { label: t('groups.makeManager'), value: 'manager' });
  }
  if (canRemoveFromGroup(person, ctx)) {
    items.push({ label: t('groups.remove'), value: 'remove', destructive: true });
  }
  return items;
}

// Managers first, then by name; list_groups sends them so, this keeps it so.
export function managersFirst(people) {
  return [...(people || [])].sort((a, b) => (b.manager - a.manager)
    || (a.display_name || '').localeCompare(b.display_name || '', undefined, { sensitivity: 'base' }));
}

// Folded for search: no case, no accents (as the members picker).
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Who "Add people" offers: the People list minus the Group's people, matching the search.
export function addable(people, group, query = '') {
  const inGroup = new Set((group?.people || []).map((p) => p.id));
  const q = fold(query.trim());
  return (people || []).filter((p) => !inGroup.has(p.id) && (!q || fold(p.display_name).includes(q)));
}

// "{n} people · {b} boards", then "Managers: a, b" or "No manager yet".
export function groupLines(t, group, nameOf) {
  const count = t(group.count === 1 ? 'groups.countOne' : 'groups.count', { n: group.count });
  const boards = t(group.boards === 1 ? 'groups.boardsOne' : 'groups.boards', { n: group.boards });
  const managers = (group.managers || []).map(nameOf);
  return [`${count} · ${boards}`,
    managers.length ? t('groups.managers', { names: managers.join(', ') }) : t('groups.noManager')];
}

function avatar(name) {
  return h('span', { className: 'pana-avatar pana-avatar--sm', 'aria-hidden': 'true' },
    h('span', { className: 'pana-avatar__initials' }, initials(name)));
}

// openGroupsView({t, api, panel, body, footer, isAdmin, myId, start, onBack, onChanged})
// -> {leave()}. `onBack`: back to People (null for a Group manager with no
// requests, whose People is this view). `onChanged`: a Group changed (the board
// list may follow). `start`: {groupId, personId} opens that Group's "Add people"
// step with the person ticked ("Add to Group" on an access request, issue #81).
export function openGroupsView({ t, api, panel, body, footer, isAdmin, myId = null, start = null, onBack = null, onChanged }) {
  const nameOf = (p) => p.display_name || t('members.noName');
  const ctx = { isAdmin, myId };
  let groups = [];
  let layers = [];
  let step = 'groups';
  let openId = null; // the Group whose step is open
  let left = false;

  function clearLayers() {
    for (const layer of layers) layer.remove();
    layers = [];
  }

  function moreButton(label, items, onPick) {
    const more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button',
      'aria-label': label }, icon('more-horizontal', 'pana-icon pana-icon--sm'));
    const menu = window.PanaMenu?.attach(more, items, onPick, { align: 'end' });
    if (menu?.el) { panel.el.append(menu.el); layers.push(menu.el); }
    return more;
  }

  function backButton(label, onClick) {
    const back = h('button', { type: 'button', className: 'pana-button pana-button--ghost people-back' },
      icon('arrow-left-01', 'pana-icon pana-icon--sm'), label);
    back.addEventListener('click', onClick);
    return back;
  }

  const current = () => groups.find((g) => g.id === openId) || null;

  async function load() {
    try {
      groups = visibleGroups((await api.listGroups()).groups, isAdmin);
    } catch (err) {
      if (left) return;
      // Only the Groups step is drawn from this list. On a Group or on "Add
      // people" the person stays where they are, and the error shows in a Toast.
      if (step === 'groups') body.replaceChildren(...head(), errorBanner(err));
      else toastError(t, err);
      return;
    }
    if (left) return;
    if (start) {
      const { groupId, personId } = start;
      start = null;
      if (groups.some((g) => g.id === groupId)) { showGroup(groupId); showAdd(personId); return; }
    }
    // Deleted, or taken out of it: back to the Groups, with their footer.
    if (step === 'group' && !current()) { showGroups(); return; }
    if (step === 'groups') renderGroups();
    else if (step === 'group') renderGroup();
  }

  function errorBanner(err) {
    return h('div', { className: 'pana-banner-frame', role: 'status' },
      h('div', { className: 'pana-banner pana-banner--warning' },
        h('div', { className: 'pana-banner__content' },
          h('div', { className: 'pana-banner__description' }, errorText(t, err)))));
  }

  function head() {
    return [onBack ? backButton(t('people.title'), onBack) : null,
      h('h3', { className: 'members-heading' }, t('groups.title'))].filter(Boolean);
  }

  // ---- Groups ---------------------------------------------------------------

  function newGroupButton() {
    const btn = h('button', { type: 'button', className: 'pana-button pana-button--primary groups-new' },
      icon('add-01', 'pana-icon pana-icon--sm'), t('groups.new'));
    btn.addEventListener('click', () => nameForm({ value: '', submitLabel: t('groups.create'),
      async save(name) {
        const { group } = await api.createGroup(name);
        toast(t('groups.created', { name: group.name }));
        openId = null;
      } }));
    return btn;
  }

  function groupsFooter() {
    footer.replaceChildren(...(isAdmin ? [newGroupButton()] : []));
    footer.hidden = !isAdmin;
  }

  // The footer turns into a name field with "Create"/"Save" and "Cancel".
  // name_taken shows under the field; other errors in a Toast.
  function nameForm({ value, submitLabel, save }) {
    const { field, input } = textField({ label: t('groups.name'), value, maxLength: MAX_GROUP_NAME, autofocus: true });
    const status = h('p', { className: 'pana-field__status pana-field__status--error', hidden: true, id: newId('status') });
    field.append(status);
    const box = input.parentElement;
    const submit = h('button', { type: 'submit', className: 'pana-button pana-button--primary' }, submitLabel);
    const cancel = h('button', { type: 'button', className: 'pana-button pana-button--secondary' }, t('common.cancel'));
    const form = h('form', { className: 'groups-name-form', novalidate: true, id: newId('form') }, field,
      h('div', { className: 'groups-name-form__buttons' }, cancel, submit));
    footer.replaceChildren(form);
    footer.hidden = false;
    panel.el.dataset.purpose = 'form'; // a click on the scrim must not lose the name
    // Only while still on the Groups: a slow save must not undo a Group's footer.
    const done = () => {
      if (left || step !== 'groups') return;
      delete panel.el.dataset.purpose;
      groupsFooter();
    };
    cancel.addEventListener('click', done);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); }
    });
    input.addEventListener('input', () => {
      status.hidden = true;
      box.classList.remove('pana-text-input--error');
      input.removeAttribute('aria-invalid');
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) { input.focus(); return; }
      if (submit.getAttribute('aria-busy')) return;
      submit.setAttribute('aria-busy', 'true');
      try {
        await save(name);
      } catch (err) {
        submit.removeAttribute('aria-busy');
        if (err?.code === 'name_taken') {
          status.textContent = errorText(t, err);
          status.hidden = false;
          box.classList.add('pana-text-input--error');
          input.setAttribute('aria-invalid', 'true');
          input.setAttribute('aria-describedby', status.id);
          input.focus();
        } else {
          toastError(t, err);
        }
        return;
      }
      done();
      onChanged?.();
      await load();
    });
    setTimeout(() => { input.focus(); input.select(); }, 50);
  }

  async function removeGroup(g) {
    const yes = await confirmAction({ t, title: t('groups.deleteTitle', { name: g.name }), text: t('groups.deleteText'),
      confirmLabel: t('groups.delete'), destructive: true });
    if (!yes) return;
    try {
      await api.deleteGroup(g.id);
      toast(t('groups.deleted', { name: g.name }));
      onChanged?.();
    } catch (err) {
      toastError(t, err);
    }
    await load();
  }

  function groupRow(g) {
    const [line1, line2] = groupLines(t, g, nameOf);
    const items = groupMenuItems(t, g, isAdmin);
    const more = items.length ? moreButton(t('groups.moreFor', { name: g.name }), items, (value) => {
      if (value === 'rename') {
        nameForm({ value: g.name, submitLabel: t('common.save'), async save(name) { await api.renameGroup(g.id, name); } });
      } else if (value === 'delete' && !(g.boards > 0)) removeGroup(g);
    }) : null;
    const row = h('li', { className: 'pana-list__item pana-list__item--wrap groups-row', tabindex: '0',
      'aria-label': t('groups.openLabel', { name: g.name }) },
    h('span', { className: 'pana-list__start' }, icon('user-group', 'pana-icon')),
    h('span', { className: 'pana-list__content' },
      h('span', { className: 'pana-list__title' }, g.name),
      h('span', { className: 'pana-list__description' }, line1),
      h('span', { className: 'pana-list__description' }, line2)),
    h('span', { className: 'pana-list__end members-row__end' }, more,
      icon('arrow-right-01', 'pana-icon pana-icon--sm')));
    const open = (e) => {
      if (more && more.contains(e.target)) return;
      if (e.target.closest?.('.pana-menu')) return;
      showGroup(g.id);
    };
    row.addEventListener('click', open);
    row.addEventListener('keydown', (e) => {
      if (e.target === row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showGroup(g.id); }
    });
    return row;
  }

  function renderGroups() {
    clearLayers();
    body.replaceChildren(...head(),
      groups.length
        ? h('ul', { className: 'pana-list pana-list--divided members-list', role: 'list', 'aria-label': t('groups.title') },
          groups.map(groupRow))
        : h('p', { className: 'members-hint' }, t(isAdmin ? 'groups.emptyAdmin' : 'groups.empty')));
  }

  function showGroups() {
    step = 'groups';
    openId = null;
    delete panel.el.dataset.purpose;
    groupsFooter();
    renderGroups();
    body.querySelector('button, [tabindex]')?.focus();
  }

  // ---- One Group ------------------------------------------------------------

  async function setManager(g, p, on) {
    try {
      await api.setGroupManager(g.id, p.id, on);
      toast(t(on ? 'groups.nowManager' : 'groups.noLongerManager', { name: nameOf(p), group: g.name }));
      onChanged?.();
    } catch (err) {
      toastError(t, err);
    }
    await load();
  }

  async function removePerson(g, p) {
    const self = !!myId && p.id === myId;
    const yes = await confirmAction({ t,
      title: t(self ? 'groups.leaveTitle' : 'groups.removeTitle', { name: nameOf(p), group: g.name }),
      text: t('groups.removeConfirm'), confirmLabel: t('groups.remove'), destructive: true });
    if (!yes) return;
    try {
      await api.removeGroupPerson(g.id, p.id);
      toast(t('groups.removed', { name: nameOf(p), group: g.name }));
      onChanged?.();
    } catch (err) {
      toastError(t, err);
    }
    await load();
  }

  function personRow(g, p) {
    const who = nameOf(p);
    const items = personMenuItems(t, p, ctx);
    const more = items.length ? moreButton(t('members.moreFor', { name: who }), items, (value) => {
      if (value === 'manager') setManager(g, p, true);
      else if (value === 'unmanager') setManager(g, p, false);
      else if (value === 'remove') removePerson(g, p);
    }) : null;
    return h('li', { className: 'pana-list__item members-row' },
      h('span', { className: 'pana-list__start' }, avatar(who)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, who),
        p.joined ? null : h('span', { className: 'pana-list__description' }, t('people.notJoined'))),
      h('span', { className: 'pana-list__end members-row__end' },
        p.manager ? h('span', { className: 'pana-badge pana-badge--purple pana-badge--sm' }, t('groups.manager')) : null,
        more));
  }

  function renderGroup() {
    const g = current();
    clearLayers();
    const people = managersFirst(g.people);
    body.replaceChildren(backButton(t('groups.title'), showGroups),
      h('div', {},
        h('h3', { className: 'members-heading' }, g.name),
        h('p', { className: 'members-hint members-hint--top' }, groupLines(t, g, nameOf)[0]),
        people.length
          ? h('ul', { className: 'pana-list pana-list--divided members-list', role: 'list', 'aria-label': g.name },
            people.map((p) => personRow(g, p)))
          : h('p', { className: 'members-hint' }, t('groups.noPeople'))));
  }

  function showGroup(id) {
    step = 'group';
    openId = id;
    delete panel.el.dataset.purpose;
    const add = h('button', { type: 'button', className: 'pana-button pana-button--primary groups-add' },
      icon('user-add-01', 'pana-icon pana-icon--sm'), t('groups.addPeople'));
    add.addEventListener('click', () => showAdd());
    footer.replaceChildren(add);
    footer.hidden = false;
    renderGroup();
    body.querySelector('.people-back')?.focus();
  }

  // ---- Add people -----------------------------------------------------------

  // preset: a person id to tick at once (from an access request).
  function showAdd(preset = null) {
    const g = current();
    if (!g) return;
    step = 'add';
    clearLayers();
    panel.el.dataset.purpose = 'form'; // ticks must not be lost on a scrim click
    const picked = new Set(typeof preset === 'string' ? [preset] : []);
    let people = null;
    const searchId = newId('search');
    const search = h('input', { className: 'pana-text-input__input', id: searchId, type: 'search', autocomplete: 'off',
      placeholder: t('groups.search'), 'aria-label': t('groups.search') });
    const searchBox = h('div', { className: 'pana-text-input' }, icon('search-01', 'pana-icon pana-icon--sm'), search);
    const content = h('div', { className: 'people-circle' }, h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
    const addBtn = h('button', { type: 'button', className: 'pana-button pana-button--primary groups-add-picked',
      'aria-disabled': 'true' }, t('people.addPicked'));
    body.replaceChildren(backButton(g.name, () => showGroup(g.id)),
      h('div', { className: 'groups-add-step' },
        h('h3', { className: 'members-heading' }, t('groups.addTo', { group: g.name })), searchBox, content));
    footer.replaceChildren(addBtn);
    footer.hidden = false;
    search.focus();

    const sync = () => {
      if (picked.size) addBtn.removeAttribute('aria-disabled');
      else addBtn.setAttribute('aria-disabled', 'true');
    };
    sync();

    const draw = () => {
      if (!people) return;
      const all = addable(people, g);
      const shown = addable(people, g, search.value);
      if (!all.length) {
        content.replaceChildren(h('p', { className: 'members-hint' }, t('groups.allIn')));
        return;
      }
      if (!shown.length) {
        content.replaceChildren(h('p', { className: 'members-hint' }, t('groups.noMatch')));
        return;
      }
      content.replaceChildren(h('ul', { className: 'people-circle__list', role: 'list' }, shown.map((p) => {
        const id = newId('pick');
        const box = h('input', { type: 'checkbox', className: 'pana-checkbox', id, checked: picked.has(p.id) });
        box.addEventListener('change', () => {
          if (box.checked) picked.add(p.id); else picked.delete(p.id);
          sync();
        });
        return h('li', { className: 'pana-checkbox-input' },
          h('label', { className: 'pana-checkbox-input__row', for: id }, box,
            h('span', { className: 'pana-checkbox-input__labels' },
              h('span', { className: 'pana-checkbox-input__label' }, nameOf(p)),
              p.email ? h('span', { className: 'pana-checkbox-input__description' }, p.email) : null)));
      })));
    };
    search.addEventListener('input', draw);

    (async () => {
      try {
        people = (await api.listPeople()).people;
      } catch (err) {
        if (step === 'add') content.replaceChildren(errorBanner(err));
        return;
      }
      if (step === 'add') draw();
    })();

    addBtn.addEventListener('click', async () => {
      if (!picked.size || addBtn.getAttribute('aria-busy')) return;
      addBtn.setAttribute('aria-busy', 'true');
      try {
        await api.addGroupPerson(g.id, [...picked]);
        toast(t(picked.size === 1 ? 'groups.addedOne' : 'groups.added', { n: picked.size, group: g.name }));
        onChanged?.();
      } catch (err) {
        addBtn.removeAttribute('aria-busy');
        toastError(t, err);
        return;
      }
      showGroup(g.id);
      await load();
    });
  }

  // ---- Start ----------------------------------------------------------------

  groupsFooter();
  body.replaceChildren(...head(), h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
  body.querySelector('button')?.focus();
  load();

  return {
    leave() {
      left = true;
      clearLayers();
      delete panel.el.dataset.purpose;
      footer.hidden = false;
    },
  };
}
