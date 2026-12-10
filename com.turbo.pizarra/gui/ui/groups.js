// The Groups view inside People, the Host's only (whiteboard-frontend.md,
// section 15; step 17). It swaps the People Dialog's body and footer, never a
// Dialog on top (issue #24):
// - Groups: a back Button ("People"), "Groups" and a List of the Groups by
//   name: name, a small AvatarGroup of its people ("Juan +5") and "{n} people".
//   "New Group" in the footer; a Dropdown per Group with Rename and Delete,
//   which says first how many boards lose the Group's access. A Group can
//   always be deleted.
// - One Group: a back Button ("Groups"), its name, its people by name, each
//   with "Remove from Group" (asks first), and "Add people" in the footer.
// - Add people: People minus those already in the Group, then the Host's
//   Circle people not yet in People, a search field, a checkbox per person and
//   one "Add" (one add_group_person with person ids and Circle keys).
import { h, newId, spinner } from './dom.js';
import { icon } from '../icons.js';
import { initials } from '../format.js';
import { textField } from './panel.js';
import { confirmAction } from './confirm.js';
import { errorText, toast, toastError } from './notices.js';
import { MAX_GROUP_NAME } from '../limits.js';
import { memberRow as avatarsOf } from './list.js';

const byName = (a, b) => (a.name || a.display_name || '').localeCompare(b.name || b.display_name || '', undefined, { sensitivity: 'base' });

// The Groups by name (list_groups already is; this keeps it so after a change).
// No DOM: tests import it.
export function sortGroups(groups) {
  return [...(groups || [])].sort(byName);
}

// The Dropdown on a Group row: Rename and Delete. Delete is never disabled:
// a Group can always be deleted (step 17). No DOM: tests import it.
export function groupMenuItems(t) {
  return [
    { label: t('groups.rename'), value: 'rename' },
    { type: 'divider' },
    { label: t('groups.delete'), value: 'delete', destructive: true },
  ];
}

// The delete AlertDialog's text: how many boards lose the Group's access, from
// list_groups' `boards` (Trash included). No DOM: tests import it.
export function deleteWarning(t, group) {
  const b = group?.boards || 0;
  if (!b) return t('groups.deleteNoBoards');
  return b === 1 ? t('groups.deleteWarnOne') : t('groups.deleteWarn', { b });
}

// "{n} people", "1 person".
export function peopleCount(t, n) {
  return t(n === 1 ? 'groups.countOne' : 'groups.count', { n });
}

// Folded for search: no case, no accents (as the members picker).
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Who "Add people" offers: People minus the Group's people, then the Host's
// Circle people not yet in People (`circle` from list_people, marked
// `fromCircle` with their key), matching the search by name. No DOM: tests import it.
export function addable(people, group, query = '', circle = []) {
  const inGroup = new Set((group?.people || []).map((p) => p.id));
  const q = fold(query.trim());
  const match = (p) => !q || fold(p.display_name).includes(q);
  return [
    ...(people || []).filter((p) => !inGroup.has(p.id) && match(p)),
    ...(circle || []).filter(match).map((c) => ({ id: `circle:${c.key}`, key: c.key, display_name: c.display_name,
      email: c.email, fromCircle: true })),
  ];
}

// The ticked ids split for add_group_person: person ids and Circle keys.
// No DOM: tests import it.
export function splitPicked(ids) {
  const personIds = [];
  const circleKeys = [];
  for (const id of ids || []) {
    if (String(id).startsWith('circle:')) circleKeys.push(String(id).slice(7));
    else personIds.push(id);
  }
  return { personIds, circleKeys };
}

function avatar(name, color) {
  const tint = color ? ` board-who__avatar board-who__avatar--${color}` : '';
  return h('span', { className: `pana-avatar pana-avatar--sm${tint}`, 'aria-hidden': 'true' },
    h('span', { className: 'pana-avatar__initials' }, initials(name)));
}

// openGroupsView({t, api, panel, body, footer, onBack, onChanged}) -> {leave()}.
// `onBack`: back to People. `onChanged`: a Group changed (the board list may follow).
// `onFailed`: shows a failed call (People closes on host_only).
export function openGroupsView({ t, api, panel, body, footer, onBack = null, onChanged, onFailed = null }) {
  // A failed call: People's handler when given (it closes on host_only), else a Toast.
  const failed = (err) => (onFailed ? onFailed(err) : toastError(t, err));
  const nameOf = (p) => p.display_name || t('members.noName');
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
      groups = sortGroups((await api.listGroups()).groups);
    } catch (err) {
      if (left) return;
      // Only the Groups step is drawn from this list. On a Group or on "Add
      // people" the person stays where they are, and the error shows in a Toast.
      if (step === 'groups') body.replaceChildren(...head(), errorBanner(err));
      else failed(err);
      return;
    }
    if (left) return;
    // Deleted meanwhile: back to the Groups, with their footer.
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
    footer.replaceChildren(newGroupButton());
    footer.hidden = false;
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
          failed(err);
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
    const yes = await confirmAction({ t, title: t('groups.deleteTitle', { name: g.name }), text: deleteWarning(t, g),
      confirmLabel: t('groups.delete'), destructive: true });
    if (!yes) return;
    try {
      await api.deleteGroup(g.id);
      toast(t('groups.deleted', { name: g.name }));
      onChanged?.();
    } catch (err) {
      failed(err);
    }
    await load();
  }

  // A small AvatarGroup of the Group's people ("Juan +5"), names in the Tooltip.
  function groupAvatars(g) {
    const shown = avatarsOf(t, (g.people || []).map((p) => ({ name: p.display_name, color: p.color })));
    if (!shown) return null;
    const items = shown.avatars.map((p) => h('span', { className: `pana-avatar board-who__avatar board-who__avatar--${p.color}` },
      h('span', { className: 'pana-avatar__initials' }, p.initial)));
    if (shown.more) items.push(h('span', { className: 'pana-avatar-group__more' }, shown.more.text));
    const el = h('div', { className: 'pana-avatar-group pana-avatar-group--sm groups-row__avatars', 'aria-hidden': 'true' }, items);
    const tip = window.PanaTooltip?.attach(el, shown.tip);
    if (tip?.el) { panel.el.append(tip.el); layers.push(tip.el); }
    el.removeAttribute('tabindex');
    return el;
  }

  function groupRow(g) {
    const more = moreButton(t('groups.moreFor', { name: g.name }), groupMenuItems(t), (value) => {
      if (value === 'rename') {
        nameForm({ value: g.name, submitLabel: t('common.save'), async save(name) { await api.renameGroup(g.id, name); } });
      } else if (value === 'delete') removeGroup(g);
    });
    const count = g.count ?? (g.people || []).length;
    const row = h('li', { className: 'pana-list__item pana-list__item--wrap groups-row', tabindex: '0',
      'aria-label': t('groups.openLabel', { name: g.name }) },
    h('span', { className: 'pana-list__start' }, icon('user-group', 'pana-icon')),
    h('span', { className: 'pana-list__content' },
      h('span', { className: 'pana-list__title' }, g.name),
      h('span', { className: 'pana-list__description groups-row__people' }, groupAvatars(g), peopleCount(t, count))),
    h('span', { className: 'pana-list__end members-row__end' }, more,
      icon('arrow-right-01', 'pana-icon pana-icon--sm')));
    const open = (e) => {
      if (more.contains(e.target)) return;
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
        : h('p', { className: 'members-hint' }, t('groups.emptyAdmin')));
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

  async function removePerson(g, p) {
    const yes = await confirmAction({ t, title: t('groups.removeTitle', { name: nameOf(p), group: g.name }),
      text: t('groups.removeConfirm'), confirmLabel: t('groups.remove'), destructive: true });
    if (!yes) return;
    try {
      await api.removeGroupPerson(g.id, p.id);
      toast(t('groups.removed', { name: nameOf(p), group: g.name }));
      onChanged?.();
    } catch (err) {
      failed(err);
    }
    await load();
  }

  function personRow(g, p) {
    const who = nameOf(p);
    const remove = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm groups-remove',
      'aria-label': `${t('groups.remove')}: ${who}` }, t('groups.remove'));
    remove.addEventListener('click', () => removePerson(g, p));
    return h('li', { className: 'pana-list__item members-row' },
      h('span', { className: 'pana-list__start' }, avatar(who, p.color)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, who),
        p.joined ? null : h('span', { className: 'pana-list__description' }, t('people.notJoined'))),
      h('span', { className: 'pana-list__end members-row__end' }, remove));
  }

  function renderGroup() {
    const g = current();
    clearLayers();
    const people = [...(g.people || [])].sort(byName);
    body.replaceChildren(backButton(t('groups.title'), showGroups),
      h('div', {},
        h('h3', { className: 'members-heading' }, g.name),
        h('p', { className: 'members-hint members-hint--top' }, peopleCount(t, g.count ?? people.length)),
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

  function showAdd() {
    const g = current();
    if (!g) return;
    step = 'add';
    clearLayers();
    panel.el.dataset.purpose = 'form'; // ticks must not be lost on a scrim click
    const picked = new Set();
    let people = null;
    let circle = [];
    let circleOk = true;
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
      const all = addable(people, g, '', circle);
      const shown = addable(people, g, search.value, circle);
      const down = circleOk ? null : h('p', { className: 'members-hint', role: 'status' }, t('groups.circleDown'));
      if (!all.length) {
        content.replaceChildren(...[h('p', { className: 'members-hint' }, t('groups.allIn')), down].filter(Boolean));
        return;
      }
      if (!shown.length) {
        content.replaceChildren(...[h('p', { className: 'members-hint' }, t('groups.noMatch')), down].filter(Boolean));
        return;
      }
      content.replaceChildren(...[h('ul', { className: 'people-circle__list', role: 'list' }, shown.map((p) => {
        const id = newId('pick');
        const box = h('input', { type: 'checkbox', className: 'pana-checkbox', id, checked: picked.has(p.id) });
        box.addEventListener('change', () => {
          if (box.checked) picked.add(p.id); else picked.delete(p.id);
          sync();
        });
        const desc = [p.email, p.fromCircle ? t('members.fromYourCircle') : ''].filter(Boolean).join(' · ');
        return h('li', { className: 'pana-checkbox-input' },
          h('label', { className: 'pana-checkbox-input__row', for: id }, box,
            h('span', { className: 'pana-checkbox-input__labels' },
              h('span', { className: 'pana-checkbox-input__label' }, nameOf(p)),
              desc ? h('span', { className: 'pana-checkbox-input__description' }, desc) : null)));
      })), down].filter(Boolean));
    };
    search.addEventListener('input', draw);

    (async () => {
      try {
        const list = await api.listPeople();
        people = list.people || [];
        circle = list.circle || [];
        circleOk = list.circle_ok !== false;
      } catch (err) {
        if (step === 'add') content.replaceChildren(errorBanner(err));
        return;
      }
      if (step === 'add') draw();
    })();

    addBtn.addEventListener('click', async () => {
      if (!picked.size || addBtn.getAttribute('aria-busy')) return;
      addBtn.setAttribute('aria-busy', 'true');
      const { personIds, circleKeys } = splitPicked([...picked]);
      try {
        await api.addGroupPerson(g.id, personIds, circleKeys);
        toast(t(picked.size === 1 ? 'groups.addedOne' : 'groups.added', { n: picked.size, group: g.name }));
        onChanged?.();
      } catch (err) {
        addBtn.removeAttribute('aria-busy');
        failed(err);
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
