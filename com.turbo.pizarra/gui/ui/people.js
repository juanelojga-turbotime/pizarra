// The People list, the admin's own screen (whiteboard-frontend.md, section 15).
// Dialog or BottomSheet from the board list, with two steps in one Dialog:
// - the list: the three sharing steps, then the Host owner's row ("Host owner ·
//   you" and Rename for the Host owner; "Host owner" and no menu for another
//   admin), then one row per person: name, the email as a second line (the one
//   place the email shows, to tell two people apart), "Hasn't opened Whiteboard"
//   with a share hint, the person's Groups, an "Admin" Badge, and a Dropdown with
//   rename, Make admin or Remove admin (issue #122) and remove.
// - "{n} asking" (issue #81): above the list, the access requests, oldest first,
//   each with "Add to Group" and "Dismiss request". A Group manager's People
//   opens on them when there are any.
// - "Add from Circle": the body is swapped (never a second Dialog) for the host's
//   Circle, a checkbox per person not yet listed, a back Button and one Add.
// - "Groups" (issue #77): the body is swapped for the Groups view (ui/groups.js).
//   A Group manager's People is that view and the requests: they keep no names or emails.
// Calls name people by their person id. Nobody types an email.
import { h, newId, spinner } from './dom.js';
import { icon } from '../icons.js';
import { ago, initials } from '../format.js';
import { askName, openPanel } from './panel.js';
import { confirmAction } from './confirm.js';
import { errorText, toast, toastError } from './notices.js';
import { MAX_DISPLAY_NAME } from '../limits.js';
import { openGroupsView, visibleGroups } from './groups.js';
import { baseColor } from '../colors.js';

function avatar(name, key, color) {
  const c = color || (key ? baseColor(key) : '');
  const tint = c ? ` board-who__avatar board-who__avatar--${c}` : '';
  return h('span', { className: `pana-avatar pana-avatar--sm${tint}`, 'aria-hidden': 'true' },
    h('span', { className: 'pana-avatar__initials' }, initials(name)));
}

function banner(text) {
  return h('div', { className: 'pana-banner-frame', role: 'status' },
    h('div', { className: 'pana-banner pana-banner--warning' },
      h('div', { className: 'pana-banner__content' },
        h('div', { className: 'pana-banner__description' }, text))));
}

// The people who ask for access, oldest request first (issue #81). list_people
// gives a request only while the person is in no Group. No DOM: tests import it.
export function askingFirst(people) {
  return (people || []).filter((p) => p.access_requested_at)
    .sort((a, b) => a.access_requested_at - b.access_requested_at);
}

// What "Add to Group" does on a request row: nothing to add to, one Group (go
// straight to its "Add people" step), or a menu of Groups. No DOM: tests import it.
export function addTargets(groups, isAdmin) {
  const list = visibleGroups(groups, isAdmin);
  return { kind: list.length === 0 ? 'none' : list.length === 1 ? 'one' : 'menu', groups: list };
}

// The Groups each person is in, from list_groups (the admin gets every Group with
// its people): {personId: [{name, manager}]}, by Group name. No DOM: tests import it.
// The Dropdown of a person's row (issue #122). No DOM: tests import it.
export function personMenuItems(t, person) {
  return [
    { label: t('people.rename'), value: 'rename' },
    person.admin ? { label: t('people.removeAdmin'), value: 'unadmin' } : { label: t('people.makeAdmin'), value: 'admin' },
    { label: t('people.remove'), value: 'remove', destructive: true },
  ];
}

// The sharing steps at the top of the list. Only the Host owner can share
// Whiteboard in Pana; another admin asks them (issue #122). No DOM: tests import it.
export function shareSteps(t, isHostOwner, hostName) {
  if (isHostOwner) return [t('people.step1'), t('people.step2'), t('people.step3')];
  return [hostName ? t('people.stepAsk', { name: hostName }) : t('people.stepAskNoName'), t('people.step3')];
}

export function groupsByPerson(groups) {
  const out = {};
  for (const g of groups || []) {
    for (const p of g.people || []) (out[p.id] ||= []).push({ name: g.name, manager: !!p.manager });
  }
  return out;
}

// onChanged: the admin's name changed, a request was answered or a Group changed
// (the board list shows all three). isAdmin false: a Group manager, who gets the
// requests and the Groups view only. myId: the caller's person id, if known (a
// Group manager may take themself out of a Group). lang: for "asked {time}".
// isHostOwner: the person who runs the host's Pana, not another admin (issue #122).
export function openPeople({ t, api, lang = 'en', adminName, onChanged, isAdmin = true, isHostOwner = isAdmin,
  myId = null }) {
  const nameOf = (p) => p.display_name || t('members.noName');
  const body = h('div', { className: 'people' });
  const add = h('button', { type: 'button', className: 'pana-button pana-button--secondary people-from-circle' },
    icon('user-add-01', 'pana-icon pana-icon--sm'), t('people.fromCircle'));
  const groupsBtn = h('button', { type: 'button', className: 'pana-button pana-button--secondary people-groups' },
    icon('user-group', 'pana-icon pana-icon--sm'), t('people.groups'));
  const panel = openPanel({ title: t('people.title'), body, footer: [groupsBtn, add], t, form: false, width: 560 });
  const footer = add.parentElement;
  let people = [];
  let groups = [];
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
      const [list, reply] = await Promise.all([api.listPeople(),
        api.listGroups().catch(() => ({ groups: [] }))]); // the badges are a help, not a must
      people = list.people;
      groups = reply.groups || [];
      groupsOf = groupsByPerson(groups);
      if (step === 'list') render();
      else if (step === 'requests') renderRequests();
    } catch (err) {
      toastError(t, err);
      if (step === 'requests' && !people.length) showGroups();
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

  function rename(p) {
    askName({ t, title: t('people.renameTitle'), label: t('people.name'), value: p.display_name,
      submitLabel: t('common.save'), maxLength: MAX_DISPLAY_NAME,
      async onSubmit(value) {
        await api.setPerson(p.id, value, p.manager);
        await load();
      },
      onError: (err) => toastError(t, err) });
  }

  async function setAdmin(p, on) {
    try {
      await api.setAdmin(p.id, on);
      toast(t(on ? 'people.nowAdmin' : 'people.noLongerAdmin', { name: nameOf(p) }));
      // Unmarking yourself takes the admin's rights away at once: the board list
      // reloads and shows what is left.
      if (!on && myId && p.id === myId) { panel.close?.(); onChanged?.(); return; }
    } catch (err) {
      toastError(t, err);
    }
    await load();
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

  // "Dismiss request" (issue #81): the admin or any Group manager. Adding the
  // person to a Group answers a request too: the back end clears it.
  async function dismiss(p) {
    try {
      await api.dismissAccessRequest(p.id);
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

  // The Host owner's row: always first. The Host owner renames themself here;
  // another admin sees the row but cannot change it (issue #122).
  function adminRow() {
    const title = name || !isHostOwner
      ? h('span', { className: 'pana-list__title' }, name || t('members.adminNoName'))
      : h('span', { className: 'pana-list__title' },
        h('button', { type: 'button', className: 'pana-link people-admin__add' }, t('people.addYourName')));
    title.querySelector('button')?.addEventListener('click', renameAdmin);
    return h('li', { className: 'pana-list__item people-admin' },
      h('span', { className: 'pana-list__start' }, avatar(name || t('members.adminNoName'), 'admin')),
      h('span', { className: 'pana-list__content' }, title,
        isHostOwner ? h('span', { className: 'pana-list__description' }, t('people.adminHelp')) : null),
      h('span', { className: 'pana-list__end members-row__end' },
        h('span', { className: 'pana-badge pana-badge--purple pana-badge--sm' },
          t(isHostOwner ? 'people.hostOwnerYou' : 'people.hostOwner')),
        isHostOwner ? moreButton(t('members.moreFor', { name: name || t('people.you') }),
          [{ label: t('people.rename'), value: 'rename' }], renameAdmin) : null));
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

  // "Add to Group" on a request: the Groups view's "Add people" step, with the
  // person ticked. With several Groups, a menu picks one first.
  function addToGroupButton(p) {
    const { kind, groups: targets } = addTargets(groups, isAdmin);
    const btn = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm people-add-to-group' },
      icon('user-add-01', 'pana-icon pana-icon--sm'), t('people.addToGroup'));
    if (kind === 'none') {
      btn.setAttribute('aria-disabled', 'true');
      btn.title = t('people.noGroupYet');
      return btn;
    }
    const go = (groupId) => showGroups({ groupId, personId: p.id });
    if (kind === 'one') {
      btn.setAttribute('aria-label', t('people.addToGroupIn', { group: targets[0].name }));
      btn.addEventListener('click', () => go(targets[0].id));
      return btn;
    }
    const menu = window.PanaMenu?.attach(btn, targets.map((g) => ({ label: g.name, value: g.id })), go, { align: 'end' });
    if (menu?.el) { panel.el.append(menu.el); layers.push(menu.el); }
    return btn;
  }

  function askingRow(p) {
    const who = nameOf(p);
    const dismissBtn = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-button--sm people-dismiss' },
      t('people.dismiss'));
    dismissBtn.addEventListener('click', () => dismiss(p));
    return h('li', { className: 'pana-list__item pana-list__item--wrap members-row people-asking__row' },
      h('span', { className: 'pana-list__start' }, avatar(who)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, who),
        p.access_note ? h('span', { className: 'pana-list__description people-asking__note' },
          t('people.askNote', { note: p.access_note })) : null,
        h('span', { className: 'pana-list__description' },
          t('people.askedWhen', { when: ago(p.access_requested_at, lang) }))),
      h('span', { className: 'pana-list__end members-row__end people-asking__actions' },
        addToGroupButton(p), dismissBtn));
  }

  // The "{n} asking" section, or null when nobody asks.
  function askingSection() {
    const asking = askingFirst(people);
    if (!asking.length) return null;
    const title = t(asking.length === 1 ? 'people.askingOne' : 'people.asking', { n: asking.length });
    return h('section', { className: 'people-asking', 'aria-label': title },
      h('h3', { className: 'members-heading' }, title),
      h('ul', { className: 'pana-list pana-list--divided members-list', role: 'list', 'aria-label': title },
        asking.map(askingRow)));
  }

  function row(p) {
    const who = nameOf(p);
    // No Manager switch since 0.14.0: Groups decide who creates boards (issue #76).
    const actions = { rename: () => rename(p), remove: () => remove(p),
      admin: () => setAdmin(p, true), unadmin: () => setAdmin(p, false) };
    const more = moreButton(t('members.moreFor', { name: who }), personMenuItems(t, p),
      (value) => actions[value]?.());
    return h('li', { className: `pana-list__item members-row${p.joined ? '' : ' pana-list__item--wrap'}` },
      h('span', { className: 'pana-list__start' }, avatar(who, null, p.color)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, who),
        h('span', { className: 'pana-list__description' },
          p.joined ? p.email : t('people.notOpenedHint', { email: p.email })),
        groupBadges(groupsOf[p.id])),
      h('span', { className: 'pana-list__end members-row__end' },
        p.admin ? h('span', { className: 'pana-badge pana-badge--purple pana-badge--sm' }, t('people.adminBadge')) : null,
        p.joined ? null : h('span', { className: 'pana-badge pana-badge--sm' }, t('people.notJoined')),
        more));
  }

  function render() {
    clearLayers();
    // replaceChildren writes a null child as the text "null": leave it out.
    body.replaceChildren(...[
      h('ol', { className: 'people-steps', 'aria-label': t('people.stepsLabel') },
        shareSteps(t, isHostOwner, name).map((step) => h('li', {}, step))),
      askingSection(),
      h('div', {},
        h('h3', { className: 'members-heading' }, t('people.listTitle', { n: people.length })),
        h('ul', { className: 'pana-list pana-list--divided members-list', role: 'list', 'aria-label': t('people.title') },
          adminRow(), people.map(row)),
        people.length ? null : h('p', { className: 'members-hint' }, t('people.empty'))),
    ].filter(Boolean));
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

  // A Group manager's requests: the "{n} asking" section alone, with "Groups"
  // in the footer. When the last request is answered, the Groups view.
  function renderRequests() {
    clearLayers();
    const section = askingSection();
    if (!section) { showGroups(); return; }
    body.replaceChildren(section);
  }

  function showRequests() {
    groupsView?.leave();
    groupsView = null;
    step = 'requests';
    delete panel.el.dataset.purpose;
    footer.replaceChildren(groupsBtn);
    renderRequests();
    groupsBtn.focus();
  }

  // "Groups": the Groups view in the same body and footer (ui/groups.js).
  // start: {groupId, personId} opens that Group's "Add people" with the person ticked.
  function showGroups(start = null) {
    groupsView?.leave();
    step = 'groups';
    clearLayers();
    const back = isAdmin ? showList : askingFirst(people).length ? showRequests : null;
    groupsView = openGroupsView({ t, api, panel, body, footer, isAdmin, myId, start,
      onBack: back, onChanged: () => { load(); onChanged?.(); } });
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
  groupsBtn.addEventListener('click', () => showGroups());

  if (!isAdmin) {
    // Opens on the requests when there are any, else on the Groups view.
    step = 'requests';
    footer.replaceChildren(groupsBtn);
    body.append(h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
    load();
    return panel;
  }
  body.append(h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
  load();
  return panel;
}
