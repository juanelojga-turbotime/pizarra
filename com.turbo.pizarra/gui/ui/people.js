// The People list, the admin's own screen (pizarra-frontend.md, section 15).
// Dialog or BottomSheet from the board list, with two steps in one Dialog:
// - the list: the three sharing steps, then the admin's own row ("Admin · you",
//   Rename only), then one row per person: name, the email as a second line (the
//   one place the email shows, to tell two people apart), "Hasn't opened Pizarra"
//   with a share hint, a Manager Switch, and a Dropdown with rename and remove.
// - "Add from Circle": the body is swapped (never a second Dialog) for the host's
//   Circle, a checkbox per person not yet listed, a back Button and one Add.
// - "Groups" (issue #77): the body is swapped for the Groups view (ui/groups.js).
//   A Group manager's People is that view alone: they keep no names or emails.
// Calls name people by their person id. Nobody types an email.
import { h, newId, spinner } from './dom.js';
import { icon } from '../icons.js';
import { initials } from '../format.js';
import { askName, openPanel } from './panel.js';
import { confirmAction } from './confirm.js';
import { errorText, toast, toastError } from './notices.js';
import { MAX_DISPLAY_NAME } from '../limits.js';
import { openGroupsView } from './groups.js';

function avatar(name) {
  return h('span', { className: 'pana-avatar pana-avatar--sm', 'aria-hidden': 'true' },
    h('span', { className: 'pana-avatar__initials' }, initials(name)));
}

function banner(text) {
  return h('div', { className: 'pana-banner-frame', role: 'status' },
    h('div', { className: 'pana-banner pana-banner--warning' },
      h('div', { className: 'pana-banner__content' },
        h('div', { className: 'pana-banner__description' }, text))));
}

// People who ask to make boards first, oldest request first; then the rest in
// the order list_people gave (issue #66). No DOM: tests import it.
export function askingFirst(people) {
  const asking = people.filter((p) => p.manager_requested_at).sort((a, b) => a.manager_requested_at - b.manager_requested_at);
  return [...asking, ...people.filter((p) => !p.manager_requested_at)];
}

// The Groups each person is in, from list_groups (the admin gets every Group with
// its people): {personId: [{name, manager}]}, by Group name. No DOM: tests import it.
export function groupsByPerson(groups) {
  const out = {};
  for (const g of groups || []) {
    for (const p of g.people || []) (out[p.id] ||= []).push({ name: g.name, manager: !!p.manager });
  }
  return out;
}

// onChanged: the admin's name changed, a request was answered or a Group changed
// (the board list shows all three). isAdmin false: a Group manager, who gets the
// Groups view only. myId: the caller's person id, if known (a Group manager may
// take themself out of a Group).
export function openPeople({ t, api, adminName, onChanged, isAdmin = true, myId = null }) {
  const nameOf = (p) => p.display_name || t('members.noName');
  const body = h('div', { className: 'people' });
  const add = h('button', { type: 'button', className: 'pana-button pana-button--secondary people-from-circle' },
    icon('user-add-01', 'pana-icon pana-icon--sm'), t('people.fromCircle'));
  const groupsBtn = h('button', { type: 'button', className: 'pana-button pana-button--secondary people-groups' },
    icon('user-group', 'pana-icon pana-icon--sm'), t('people.groups'));
  const panel = openPanel({ title: t('people.title'), body, footer: [groupsBtn, add], t, form: false, width: 560 });
  const footer = add.parentElement;
  let people = [];
  let groupsOf = {};
  let layers = [];
  let name = adminName || '';
  let step = 'list';
  let groupsView = null;

  function clearLayers() {
    for (const layer of layers) layer.remove();
    layers = [];
  }

  async function load() {
    try {
      const [list, groups] = await Promise.all([api.listPeople(),
        api.listGroups().catch(() => ({ groups: [] }))]); // the badges are a help, not a must
      people = list.people;
      groupsOf = groupsByPerson(groups.groups);
      if (step === 'list') render();
    } catch (err) {
      toastError(t, err);
    }
  }

  function renameAdmin() {
    askName({ t, title: t('people.adminNameTitle'), label: t('people.name'), value: name,
      submitLabel: t('common.save'), maxLength: MAX_DISPLAY_NAME, helper: t('people.adminHelp'),
      async onSubmit(value) {
        await api.setAdminName(value);
        name = value;
        toast(t('members.nameSaved'));
        onChanged?.();
        if (step === 'list') render();
      },
      onError: (err) => toastError(t, err) });
  }

  async function setManager(p, on, sw) {
    sw.setAttribute('aria-disabled', 'true');
    try {
      // An empty name keeps the stored one: a guest who has not typed theirs yet is still asked.
      await api.setPerson(p.id, p.display_name || '', on);
      toast(t(on ? 'people.nowManager' : 'people.noLongerManager', { name: nameOf(p) }));
    } catch (err) {
      toastError(t, err);
    }
    await load();
    if (p.manager_requested_at) onChanged?.(); // the count on "People" goes down
  }

  function rename(p) {
    askName({ t, title: t('people.renameTitle'), label: t('people.name'), value: p.display_name,
      submitLabel: t('common.save'), maxLength: MAX_DISPLAY_NAME,
      async onSubmit(value) {
        await api.setPerson(p.id, value, p.manager);
        await load();
      },
      onError: (err) => toastError(t, err) });
  }

  async function remove(p) {
    const who = nameOf(p);
    const yes = await confirmAction({ t, title: t('people.removeTitle', { name: who }), text: t('people.removeText'),
      confirmLabel: t('people.remove'), destructive: true });
    if (!yes) return;
    try {
      await api.removePerson(p.id);
      toast(t('people.removed', { name: who }));
    } catch (err) {
      toastError(t, err);
    }
    await load();
  }

  // "Dismiss request" on a row that asks to make boards (issue #66). Turning on
  // Manager answers a request too: the back end clears it.
  async function dismiss(p) {
    try {
      await api.dismissManagerRequest(p.id);
      toast(t('people.dismissed', { name: nameOf(p) }));
    } catch (err) {
      toastError(t, err);
    }
    await load();
    onChanged?.();
  }

  function moreButton(label, items, onPick) {
    const more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button',
      'aria-label': label }, icon('more-horizontal', 'pana-icon pana-icon--sm'));
    const menu = window.PanaMenu?.attach(more, items, onPick, { align: 'end' });
    if (menu?.el) { panel.el.append(menu.el); layers.push(menu.el); }
    return more;
  }

  // The admin's own row: always first, no Manager switch, Rename only.
  function adminRow() {
    const title = name
      ? h('span', { className: 'pana-list__title' }, name)
      : h('span', { className: 'pana-list__title' },
        h('button', { type: 'button', className: 'pana-link people-admin__add' }, t('people.addYourName')));
    title.querySelector('button')?.addEventListener('click', renameAdmin);
    return h('li', { className: 'pana-list__item people-admin' },
      h('span', { className: 'pana-list__start' }, avatar(name || t('members.adminNoName'))),
      h('span', { className: 'pana-list__content' }, title,
        h('span', { className: 'pana-list__description' }, t('people.adminHelp'))),
      h('span', { className: 'pana-list__end members-row__end' },
        h('span', { className: 'pana-badge pana-badge--purple pana-badge--sm' }, t('people.adminYou')),
        moreButton(t('members.moreFor', { name: name || t('people.you') }),
          [{ label: t('people.rename'), value: 'rename' }], renameAdmin)));
  }

  // The person's Groups as small Badges; a star before a Group they manage.
  function groupBadges(groups) {
    if (!groups?.length) return null;
    return h('span', { className: 'people-group-badges' }, groups.map((g) => h('span', {
      className: 'pana-badge pana-badge--sm', title: g.manager ? t('people.groupBadge', { group: g.name }) : null },
    g.manager ? icon('star', 'pana-icon pana-icon--xsm') : null,
    g.manager ? h('span', { className: 'pana-visually-hidden' }, t('people.groupBadge', { group: g.name })) : null,
    h('span', { 'aria-hidden': g.manager ? 'true' : null }, g.name))));
  }

  function row(p) {
    const who = nameOf(p);
    const swId = newId('manager');
    const sw = h('input', { type: 'checkbox', role: 'switch', className: 'pana-switch pana-switch--sm', id: swId,
      checked: p.manager, 'aria-label': t('people.managerOf', { name: who }) });
    sw.addEventListener('change', () => setManager(p, sw.checked, sw));
    const asks = !!p.manager_requested_at;
    const actions = { rename: () => rename(p), remove: () => remove(p), dismiss: () => dismiss(p) };
    const more = moreButton(t('members.moreFor', { name: who }), [
      ...(asks ? [{ label: t('people.dismiss'), value: 'dismiss' }] : []),
      { label: t('people.rename'), value: 'rename' },
      { label: t('people.remove'), value: 'remove', destructive: true },
    ], (value) => actions[value]?.());
    return h('li', { className: `pana-list__item members-row${p.joined ? '' : ' pana-list__item--wrap'}` },
      h('span', { className: 'pana-list__start' }, avatar(who)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, who),
        h('span', { className: 'pana-list__description' },
          p.joined ? p.email : t('people.notOpenedHint', { email: p.email })),
        groupBadges(groupsOf[p.id])),
      h('span', { className: 'pana-list__end members-row__end' },
        asks ? h('span', { className: 'pana-badge pana-badge--orange pana-badge--sm' }, t('people.asks')) : null,
        p.joined ? null : h('span', { className: 'pana-badge pana-badge--sm' }, t('people.notJoined')),
        h('label', { className: 'people-manager', for: swId }, h('span', {}, t('people.manager')), sw),
        more));
  }

  function render() {
    clearLayers();
    body.replaceChildren(
      h('ol', { className: 'people-steps', 'aria-label': t('people.stepsLabel') },
        h('li', {}, t('people.step1')), h('li', {}, t('people.step2')), h('li', {}, t('people.step3'))),
      h('div', {},
        h('h3', { className: 'members-heading' }, t('people.listTitle', { n: people.length })),
        h('ul', { className: 'pana-list pana-list--divided members-list', role: 'list', 'aria-label': t('people.title') },
          adminRow(), askingFirst(people).map(row)),
        people.length ? null : h('p', { className: 'members-hint' }, t('people.empty'))));
  }

  function showList() {
    groupsView?.leave();
    groupsView = null;
    step = 'list';
    delete panel.el.dataset.purpose;
    footer.replaceChildren(groupsBtn, add);
    render();
    add.focus();
  }

  // "Groups": the Groups view in the same body and footer (ui/groups.js).
  function showGroups() {
    step = 'groups';
    clearLayers();
    groupsView = openGroupsView({ t, api, panel, body, footer, isAdmin, myId,
      onBack: isAdmin ? showList : null, onChanged: () => { if (isAdmin) load(); onChanged?.(); } });
  }

  // "Add from Circle", the second step: the host's Circle, a checkbox for each
  // person not yet in the People list. One add_person per person picked.
  function showCircle() {
    step = 'circle';
    // A task now: a click on the scrim must not close the Dialog and lose the ticks.
    panel.el.dataset.purpose = 'form';
    clearLayers();
    const picked = new Map();
    const back = h('button', { type: 'button', className: 'pana-button pana-button--ghost people-back' },
      icon('arrow-left-01', 'pana-icon pana-icon--sm'), t('people.title'));
    back.addEventListener('click', showList);
    const content = h('div', { className: 'people-circle' }, h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
    const addBtn = h('button', { type: 'button', className: 'pana-button pana-button--primary people-add-picked',
      'aria-disabled': 'true' }, t('people.addPicked'));
    body.replaceChildren(back, h('div', {}, h('h3', { className: 'members-heading' }, t('people.circleTitle')), content));
    footer.replaceChildren(addBtn);
    back.focus();

    const sync = () => {
      if (picked.size) addBtn.removeAttribute('aria-disabled');
      else addBtn.setAttribute('aria-disabled', 'true');
    };

    (async () => {
      let circle;
      try {
        circle = (await api.readCircle()).people;
      } catch (err) {
        if (step === 'circle') content.replaceChildren(banner(errorText(t, err)));
        return;
      }
      const fresh = circle.filter((p) => !p.listed);
      if (!fresh.length) {
        content.replaceChildren(h('p', { className: 'members-hint' }, t(circle.length ? 'people.circleAllListed' : 'people.circleEmpty')));
        return;
      }
      content.replaceChildren(h('ul', { className: 'people-circle__list', role: 'list' }, fresh.map((p) => {
        const id = newId('circle');
        const box = h('input', { type: 'checkbox', className: 'pana-checkbox', id });
        box.addEventListener('change', () => {
          if (box.checked) picked.set(p.email, p); else picked.delete(p.email);
          sync();
        });
        return h('li', { className: 'pana-checkbox-input' },
          h('label', { className: 'pana-checkbox-input__row', for: id }, box,
            h('span', { className: 'pana-checkbox-input__labels' },
              h('span', { className: 'pana-checkbox-input__label' }, p.display_name),
              h('span', { className: 'pana-checkbox-input__description' }, p.email))));
      })));
    })();

    addBtn.addEventListener('click', async () => {
      if (!picked.size || addBtn.getAttribute('aria-busy')) return;
      addBtn.setAttribute('aria-busy', 'true');
      let added = 0;
      for (const p of picked.values()) {
        try {
          await api.addPerson(p.email, p.display_name);
          added += 1;
        } catch (err) {
          toastError(t, err);
          break;
        }
      }
      addBtn.removeAttribute('aria-busy');
      if (added) toast(t(added === 1 ? 'people.addedOne' : 'people.added', { n: added }));
      showList();
      load();
    });
  }

  add.addEventListener('click', showCircle);
  groupsBtn.addEventListener('click', showGroups);

  if (!isAdmin) {
    showGroups();
    return panel;
  }
  body.append(h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
  load();
  return panel;
}
