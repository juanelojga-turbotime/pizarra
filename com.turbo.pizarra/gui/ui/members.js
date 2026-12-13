// Who has access (#199). The server decides access. This panel groups the
// answer by where each person's Role comes from and edits only board access.
import { h, newId, spinner } from './dom.js';
import { icon } from '../icons.js';
import { initial } from '../format.js';
import { openPanel } from './panel.js';
import { toast, toastError } from './notices.js';
import { baseColor } from '../colors.js';

const LEAVE = new Set(['not_member', 'board_in_trash', 'identity_mismatch', 'not_found']);

function avatar(name, key, color) {
  const c = color || (key ? baseColor(key) : '');
  const tint = c ? ` board-who__avatar board-who__avatar--${c}` : '';
  return h('span', { className: `pana-avatar${tint}`, 'aria-hidden': 'true' },
    h('span', { className: 'pana-avatar__initials' }, initial(name)));
}

// Lower case, without accents: "Ramirez" finds "Ramírez" (issue #18).
// Letters that NFD does not split into a base letter and a mark.
const PLAIN = { ø: 'o', ł: 'l', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe' };

export function fold(text) {
  return (text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[øłđßæœ]/g, (c) => PLAIN[c]);
}

// A Circle entry not yet in People, as a pickable row. Its id is never a
// person id (those have no colon), so the two kinds cannot be mixed up.
export const circleRow = (c) => ({ ...c, id: `circle:${c.key}`, fromCircle: true });

const emailKey = (email) => (email || '').trim().toLowerCase();

// Keep accents and punctuation in addresses. Only names ignore accents.
function matchesPerson(query) {
  const email = emailKey(query);
  const name = fold(email);
  return (p) => emailKey(p.email).includes(email) || fold(p.display_name).includes(name);
}

function identity(t, person) {
  return person.email || person.display_name || t(person.host ? 'members.adminNoName' : 'members.noName');
}

// The people who can still be added: the People list first, then the Circle
// people who are not in it yet, minus who is on the board.
// list_members gives the Host, the Owner and own rows only, so someone with
// access only through the board's Group can still get a row of their own,
// which then decides their Role.
export function candidates(people, members, query, circle = []) {
  const on = new Set(members.map((m) => m.id).filter(Boolean));
  const q = emailKey(query);
  // An existing address must never select a longer address containing it.
  if (q && members.some((m) => emailKey(m.email) === q)) return [];
  return [...people.filter((p) => !on.has(p.id)), ...circle.map(circleRow)]
    .filter(matchesPerson(query));
}

// Resolve across all matches before the Typeahead limits the visible list.
export function typedPick(found, query) {
  const q = emailKey(query);
  if (!q) return null;
  if (found.length === 1) return found[0];
  const addresses = found.filter((p) => emailKey(p.email) === q);
  if (addresses.length) return addresses.length === 1 ? addresses[0] : null;
  const name = fold(q);
  const exact = found.filter((p) => fold(p.display_name).trim() === name);
  return exact.length === 1 ? exact[0] : null;
}

// Whether the caller may change who has access: the Owner, the Host and
// Admins, on a computer. No DOM: tests import it.
export const CHANGERS = new Set(['owner', 'host', 'admin']);
export function canChangeAccess(role, { phone = false } = {}) {
  return !phone && CHANGERS.has(role);
}

// The Group Selector's entries: "No group" (value '') first, then every Group
// by name from list_groups (or the board's own Group alone when it failed).
// No DOM: tests import it.
export function groupOptions(t, groups = [], current = null) {
  const list = [...groups];
  if (current && !list.some((g) => g.id === current.id)) list.push({ id: current.id, name: current.name });
  list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return [{ value: '', label: t('group.none') }, ...list.map((g) => ({ value: g.id, label: g.name }))];
}

// The Role entries for a person: "can view" and "can edit".
// "Who has access" names a Role one way only (issue #184, item 11; glossary:
// Editor is "can edit", Viewer is "can view").
export function groupRoleOptions(t) {
  return [{ value: 'viewer', label: t('members.groupView') }, { value: 'editor', label: t('members.groupEdit') }];
}

// What a pick in the Group Selector sends to set_board_group, or null when
// nothing changed. `pick`: {group: id or ''}. A Group always gets "can edit"
// (11 Dec 2026), so there is no Role to send. `toast`: the key of the Toast.
// No DOM: tests import it.
export function groupChange(group, pick) {
  if (!pick || !('group' in pick)) return null;
  const id = pick.group || '';
  if (id === (group?.id || '')) return null;
  return { groupId: id, toast: 'members.groupSaved' };
}

// The Group for someone who cannot change it: "Group: Design · can edit",
// or "No group". No DOM: tests import it.
export function groupLine(t, group) {
  if (!group) return t('group.none');
  return t('members.groupLine', { group: group.name,
    role: t(group.role === 'editor' ? 'members.groupEdit' : 'members.groupView') });
}

// The announcement after adding a person: it says their own Role beats the Group's
// when they are in the board's Group (issue #185). No DOM.
export function addedMessage(t, data, person) {
  const inGroup = !!person?.id && (data?.group?.people || []).some((p) => p.id === person.id);
  return t(inGroup ? 'members.addedOverGroup' : 'members.added', { name: identity(t, person) });
}

// The Host and Admins can open boards independently of this list. A Host
// who owns the board appears once as Owner. A direct Role wins over a Group.
export function accessRows(data, { canChange = false } = {}) {
  const members = data.members || [];
  const group = data.group?.people || [];
  const assigned = new Set(members.map((m) => m.id));
  const inGroup = new Set(group.map((p) => p.id));
  function entry(member, kind) {
    const you = member.host ? data.me === 'admin' : !!member.id && member.id === data.me;
    const editable = canChange && kind === 'direct';
    return { member, kind, you, editable, inGroup: inGroup.has(member.id),
      remove: editable && !you };
  }
  return {
    owner: members.filter((m) => m.owner).map((m) => entry(m, 'owner')),
    direct: members.filter((m) => !m.host && !m.owner).map((m) => entry(m, 'direct')),
    group: group.filter((p) => !assigned.has(p.id)).map((p) => entry({ ...p, role: data.group.role }, 'group')),
  };
}

const PREVIEW = 5;

// Search starts with both sections open. Clearing it restores the previous
// choices. Show all and opening a section are independent.
export function listState() {
  const defaults = () => ({ direct: { open: true, all: false }, group: { open: false, all: false } });
  const normal = defaults();
  let query = '';
  let matchesQuery = matchesPerson('');
  let state = normal;
  return {
    search(text) {
      query = text.trim();
      matchesQuery = matchesPerson(query);
      state = query ? defaults() : normal;
      if (query) state.group.open = true;
    },
    matches(entry) { return matchesQuery(entry.member); },
    toggle(key, field) { state[key][field] = !state[key][field]; },
    reveal(key, index) {
      state[key].open = true;
      if (index >= PREVIEW) state[key].all = true;
    },
    section(key, entries) {
      const matches = entries.filter((entry) => this.matches(entry));
      const { open, all } = state[key];
      return { open, all, count: matches.length, more: matches.length > PREVIEW,
        hidden: !!query && !matches.length, rows: all ? matches : matches.slice(0, PREVIEW) };
    },
  };
}

// Compare the people who rely on the Group alone. A change never clears
// someone's direct Role, even when it differs from the Group's Role.
export function groupImpact(data, next) {
  const assigned = new Set(data.members.map((m) => m.id));
  const current = data.group?.people || [];
  const future = next?.people || [];
  function difference(a, b) {
    const ids = new Set(b.map((p) => p.id));
    return a.filter((p) => !assigned.has(p.id) && !ids.has(p.id));
  }
  return { gain: difference(future, current), lose: difference(current, future) };
}

export function addHint(t, { isHost, hostName }) {
  if (isHost) return t('members.hostHint');
  return hostName ? t('members.askHost', { host: hostName }) : t('members.askHostNoName');
}

function button(text, onClick, variant = 'ghost', glyph) {
  return h('button', { type: 'button', className: 'pana-button pana-button--sm pana-button--' + variant, onClick },
    glyph && icon(glyph), text);
}

function field(input, glyph, ...end) {
  return h('div', { className: 'pana-typeahead' }, icon(glyph, 'pana-typeahead__icon'), input, ...end);
}

function addForm(t, data, directory, onAdd) {
  const { people = [], circle = [] } = directory;
  const host = data.members.find((m) => m.host);
  const isHost = data.me === 'admin';
  const input = h('input', { className: 'pana-typeahead__input', type: 'search', autocomplete: 'off',
    role: 'combobox', 'aria-expanded': 'false', 'aria-autocomplete': 'list',
    'aria-label': t('members.addTitle'), placeholder: t('members.find') });
  const list = h('div', { className: 'pana-typeahead__list', role: 'listbox', hidden: true,
    'aria-label': t('members.suggestions') });
  const box = field(input, 'user-add-01', list);
  box.classList.add('members-pick');
  const roles = h('div', { className: 'pana-segmented', role: 'radiogroup', 'aria-label': t('members.role') },
    groupRoleOptions(t).map(({ value, label }) => h('button', {
      className: 'pana-segmented__item', type: 'button', role: 'radio', 'data-value': value,
      'aria-checked': String(value === 'editor'), tabindex: value === 'editor' ? '0' : '-1',
    }, label)));
  const add = h('button', { type: 'submit', disabled: true, className: 'pana-button pana-button--primary' }, t('members.add'));
  const selected = h('span', { className: 'members-selected members-hint', hidden: true, role: 'status' });
  const form = h('form', { className: 'members-add' }, box, roles, add, selected);
  const via = new Set((data.group?.people || []).map((p) => p.id));
  let picked = null;
  function select(person) {
    picked = person;
    add.disabled = !person;
    // A single-line input can hide the domain. Keep the full selection visible
    // when it overflows or a partial search has already enabled Add.
    selected.textContent = person ? identity(t, person) : '';
    selected.hidden = !person || (input.value === selected.textContent && input.scrollWidth <= input.clientWidth);
  }
  const search = window.PanaTypeahead.attach(box, (q) => {
    const found = candidates(people, data.members, q, circle);
    select(typedPick(found, q));
    return found.slice(0, 50).map((p) => ({
      label: identity(t, p), value: p,
      description: [p.email && p.display_name, p.fromCircle ? t(isHost ? 'members.fromYourCircle' : 'members.fromHostCircle')
        : via.has(p.id) ? t('members.via', { group: data.group.name }) : p.joined ? '' : t('members.notJoined')]
        .filter(Boolean).join(' · '),
    }));
  }, (item) => select(item.value));
  input.addEventListener('input', () => {
    const q = input.value.trim();
    if (!q) {
      select(null);
      return;
    }
    const empty = list.querySelector('.pana-typeahead__empty');
    if (empty) {
      const matches = matchesPerson(q);
      const assigned = data.members.some((m) => (!m.host || m.owner) && matches(m));
      empty.textContent = assigned ? t('members.alreadyAdded')
        : t('members.noMatch', { q }) + ' ' + addHint(t, { isHost, hostName: host?.display_name });
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!picked) return;
    search.close();
    onAdd(picked, roles.querySelector('[aria-checked=true]').dataset.value);
  });
  return form;
}

function accessSearch(t, onSearch) {
  const input = h('input', { className: 'pana-typeahead__input', type: 'search', autocomplete: 'off',
    'aria-label': t('members.searchLabel') });
  const clear = button('', () => { input.value = ''; search(); input.focus(); }, 'ghost', 'cancel-01');
  clear.classList.add('pana-icon-button');
  clear.setAttribute('aria-label', t('members.clear'));
  clear.hidden = true;
  function search() {
    clear.hidden = !input.value;
    onSearch(input.value);
  }
  input.addEventListener('input', search);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && input.value) { e.preventDefault(); clear.click(); }
  });
  return { el: field(input, 'search-01', clear), input, clear };
}

// The list and its menus have one lifetime. Redrawing a filtered list keeps
// the pinned fields (including a name being typed) and drops the old menus.
function accessList({ t, panel, canManage, onRole, onGroup }) {
  const state = listState();
  const roster = h('div', { className: 'members-roster', role: 'region', 'aria-label': t('members.menu') });
  const status = h('span', { className: 'pana-selector-label', role: 'status' });
  const filter = accessSearch(t, search);
  let rows, data, groups, emails;
  let searching = false;
  let savedScroll = 0;
  const menus = [];
  const note = (s) => h('p', { className: 'members-hint' }, s);
  const card = (items) => h('div', { className: 'pana-card pana-card--flush' },
    h('ul', { className: 'pana-list pana-list--divided members-list' }, items));
  const roleText = (role) => t(role === 'viewer' ? 'members.groupView' : 'members.groupEdit');

  function menu(label, aria, items, select, group = false) {
    const trigger = button(h('span', {}, label), null, group ? 'secondary' : 'ghost', group ? 'user-group' : null);
    trigger.classList.add(group ? 'members-group' : 'members-role');
    trigger.setAttribute('aria-label', aria);
    trigger.append(icon('arrow-down-01', 'pana-icon pana-icon--sm pana-icon--secondary'));
    const control = window.PanaMenu.attach(trigger, items, (value) => {
      control.close();
      select(value, trigger);
    }, { align: 'end' });
    panel.el.append(control.el);
    menus.push(control.el);
    return trigger;
  }

  function roleMenu(entry, name) {
    const { member, inGroup, remove } = entry;
    const roles = groupRoleOptions(t).reverse();
    const items = [{ type: 'radio-group', items: roles.map((o) => ({ ...o, checked: o.value === member.role })) }];
    if (remove) items.push({ type: 'divider' }, { value: 'remove', destructive: !inGroup,
      label: inGroup ? t('members.useGroup', { group: data.group.name }) : t('members.removeAccess') });
    const label = roleText(member.role);
    return menu(label, t('members.roleOf', { name }) + ' · ' + label, items, (value) => onRole(entry, value));
  }

  function row(entry) {
    const { member, kind, you, inGroup, editable } = entry;
    const name = identity(t, member);
    const description = member.display_name && member.display_name !== name ? [member.display_name] : [];
    if (kind === 'direct' && inGroup) description.push(t('members.override', { group: data.group.name }));
    if (!member.host && !member.joined) description.push(t('members.notJoined'));
    const label = kind === 'owner' ? t('role.owner') : roleText(member.role);
    return h('li', { className: 'pana-list__item members-row', 'data-person': member.id, tabindex: editable ? null : '-1' },
      avatar(member.display_name || name, member.host ? 'admin' : null, member.color),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, you ? t('members.you', { name }) : name),
        description.length ? h('span', { className: 'pana-list__description' }, description.join(' · ')) : null),
      kind === 'group' ? null : h('span', { className: 'pana-list__end' }, editable ? roleMenu(entry, name)
        : h('span', { className: 'members-fixed' }, label)));
  }

  function groupPicker() {
    const group = data.group;
    if (!canManage) return h('span', { className: 'members-group__line' }, groupLine(t, group));
    const items = groupOptions(t, groups, group).filter((o) => o.value).map((o) => ({ ...o, disabled: o.value === group?.id }));
    if (group) items.push({ type: 'divider' }, { value: '', destructive: true, label: t('members.unlink') });
    if (!items.length) return t('group.none');
    const label = group?.name || t('members.chooseGroup');
    return menu(label, t('members.group') + ' · ' + label, items, (id, trigger) => {
      const change = groupChange(group, { group: id });
      if (!change) return;
      const next = groups.find((g) => g.id === id);
      const { gain, lose } = groupImpact(data, next);
      const summary = (list) => list.length > 4 ? String(list.length)
        : list.map((p) => emails.get(p.id) || identity(t, p)).join(', ');
      const cancel = () => { confirmation.remove(); panel.setEscape(null); trigger.focus(); };
      const confirm = button(t(next ? 'members.link' : 'members.unlink'), () => onGroup(change), 'primary');
      const confirmation = h('div', { className: 'members-confirm pana-card' },
        h('h3', { className: 'members-heading' }, t(next ? 'members.confirmLink' : 'members.confirmUnlink',
          { group: (next || group).name })),
        gain.length ? note(t('members.gain', { names: summary(gain) })) : null,
        lose.length ? note(t('members.lose', { names: summary(lose) })) : null,
        note(t('members.keepDirect')),
        h('div', { className: 'members-actions' }, button(t('common.cancel'), cancel), confirm));
      roster.querySelector('.members-confirm')?.remove();
      trigger.closest('.members-section').after(confirmation);
      panel.setEscape(cancel);
      confirmation.querySelector('button').focus();
    }, true);
  }

  function section(key, result) {
    if (result.hidden) return null;
    const label = t(key === 'direct' ? 'members.direct' : 'members.groupAccess');
    const id = newId('access');
    const count = result.count === rows[key].length ? String(result.count)
      : t('members.matches', { count: result.count, total: rows[key].length });
    const toggle = button(label, () => {
      state.toggle(key, 'open');
      render();
      const heading = roster.querySelector('[data-section="' + key + '"]');
      heading.querySelector('button').focus({ preventScroll: true });
      if (!result.open) heading.nextElementSibling.scrollIntoView({ block: 'nearest' });
    }, 'ghost', 'arrow-down-01');
    toggle.classList.add('members-toggle');
    toggle.setAttribute('aria-expanded', String(result.open));
    toggle.setAttribute('aria-controls', id);
    toggle.append(h('span', { className: 'pana-badge' }, count));
    const heading = h('div', { className: 'members-section', 'data-section': key },
      h('h3', { className: 'members-heading' }, toggle), key === 'group' ? groupPicker() : null);
    const content = h('div', { id, hidden: !result.open });
    const container = h('div', {}, heading, content);
    if (!result.open) return container;
    if (!result.count) {
      content.append(note(t(key === 'direct' ? 'members.emptyDirect'
        : data.group ? 'members.emptyGroup' : 'members.noGroup')));
      return container;
    }
    const items = result.rows.map(row);
    if (result.more) {
      const more = button(t(result.all ? 'members.fewer' : 'members.showAll', { count: result.count }), () => {
        const keyboard = more.matches(':focus-visible');
        state.toggle(key, 'all');
        render();
        const list = roster.querySelector('[data-section="' + key + '"]').nextElementSibling;
        const target = result.all ? list.querySelector('.members-more button') : list.querySelectorAll('.members-row')[PREVIEW];
        target.scrollIntoView({ block: 'nearest' });
        if (keyboard) (target.querySelector('button') || target).focus({ preventScroll: true });
      });
      more.setAttribute('aria-expanded', String(result.all));
      more.append(icon('arrow-down-01'));
      items.push(h('li', { className: 'pana-list__item members-more' }, more));
    }
    content.append(card(items));
    return container;
  }

  function render() {
    const top = roster.scrollTop;
    panel.setEscape(null);
    for (const el of menus.splice(0)) el.remove();
    const owner = rows.owner.filter((r) => state.matches(r));
    const direct = state.section('direct', rows.direct);
    const group = state.section('group', rows.group);
    const count = owner.length + direct.count + group.count;
    const parts = owner.length ? [card(owner.map(row))] : [];
    if (!count && filter.input.value.trim()) parts.push(note(t('members.noResults')));
    else parts.push(...[section('direct', direct), section('group', group)].filter(Boolean));
    roster.replaceChildren(...parts);
    roster.scrollTop = top;
    status.textContent = t('members.resultCount', { count });
  }

  function search(text) {
    if (!searching) savedScroll = roster.scrollTop;
    searching = !!text.trim();
    state.search(text);
    render();
    roster.scrollTop = searching ? 0 : savedScroll;
  }

  function update(reply, options, people, revealId) {
    data = reply;
    groups = options;
    // list_groups omits emails. Look up future Group members by person id.
    emails = new Map(people.map((p) => [p.id, p.email]));
    rows = accessRows(data, { canChange: canManage });
    const count = rows.owner.length + rows.direct.length + rows.group.length;
    filter.input.placeholder = t(count === 1 ? 'members.searchOne' : 'members.search', { count });
    if (revealId) {
      const index = rows.direct.findIndex((r) => r.member.id === revealId);
      if (index >= 0) {
        filter.input.value = '';
        filter.clear.hidden = true;
        searching = false;
        state.search('');
        state.reveal('direct', index);
      }
    }
    render();
    if (revealId) {
      const added = [...roster.querySelectorAll('[data-person]')].find((el) => el.dataset.person === revealId);
      added?.classList.add('members-recent');
      added?.scrollIntoView({ block: 'nearest' });
    }
  }
  return { elements: [filter.el, status, roster], update };
}

// The board and the card menu share this panel. The latter refreshes its card
// after a change, including Undo after the panel has closed.
export function openMembers({ t, api, board, role, phone = false, onLeave, onRoleChanged, onClose }) {
  const canManage = canChangeAccess(role, { phone });
  const body = h('div', { className: 'members' });
  let data, changed = false, closed = false, gone = false, saving = false;
  const panel = openPanel({ title: t('members.title', { board: board.name }), body, t, form: false, width: 560,
    height: 'fixed', onClose: () => { closed = true; if (!gone) onClose?.(changed); } });
  panel.el.classList.add('members-panel');
  const list = accessList({ t, panel, canManage, onRole, onGroup });
  const live = h('span', { role: 'status', className: 'pana-selector-label' });
  const controls = h('div', { className: 'members-controls' });

  function fail(err) {
    if (gone) return;
    if (LEAVE.has(err.code)) {
      gone = true;
      panel.close();
      onLeave(err);
      return;
    }
    toastError(t, err);
    if (err.code === 'role_refused' || err.code === 'host_only') {
      gone = true;
      panel.close();
      onRoleChanged?.();
    }
  }

  async function load(revealId) {
    if (gone || closed) return;
    try {
      const [members, directory, groupList] = await Promise.all([
        api.listMembers(board.id),
        canManage ? api.listShareCandidates(board.id) : {},
        canManage ? api.listGroups().catch(() => ({ groups: [] })) : {},
      ]);
      if (gone || closed) return;
      data = members;
      const parts = [];
      if (canManage) {
        parts.push(addForm(t, data, directory, add));
        if (directory.circle_ok === false) parts.push(h('p', { className: 'members-hint', role: 'status' }, t('members.circleDown')));
      }
      controls.replaceChildren(...parts);
      if (!body.contains(live)) body.replaceChildren(live, controls, ...list.elements);
      list.update(data, groupList.groups || [], directory.people || [], revealId);
    } catch (err) {
      fail(err);
      if (!closed && !gone && !data) {
        body.replaceChildren(button(t('common.retry'), () => load(), 'secondary'));
      }
    }
  }

  async function save(request, message, { reveal = false, undo } = {}) {
    if (saving || gone) return;
    saving = true;
    body.inert = true;
    body.setAttribute('aria-busy', 'true');
    let id;
    try {
      const result = await request();
      changed = true;
      if (reveal) id = result?.member?.id;
      if (!undo) live.textContent = message;
      if (closed) onClose?.(true);
    } catch (err) {
      fail(err);
      return;
    } finally {
      await load(id);
      body.inert = false;
      body.removeAttribute('aria-busy');
      saving = false;
      if (id && !closed) body.querySelector('.members-pick input')?.focus({ preventScroll: true });
    }
    if (undo) toast(message, { action: t('common.undo'), duration: 8000, onAction: undo });
  }

  function add(person, value) {
    const message = addedMessage(t, data, person);
    return save(() => person.fromCircle ? api.addCircleMember(board.id, person.key, value)
      : api.setMember(board.id, person.id, value), message, { reveal: true });
  }

  function onRole({ member, inGroup, remove }, value) {
    const name = identity(t, member);
    if (value === 'remove' && remove) {
      const message = inGroup ? t('members.restored', { name, group: data.group.name }) : t('members.removed', { name });
      return save(() => api.removeMember(board.id, member.id), message, {
        undo: () => add(member, member.role),
      });
    }
    return save(() => api.setMember(board.id, member.id, value),
      t(value === 'editor' ? 'members.nowEditor' : 'members.nowViewer', { name }));
  }

  function onGroup(change) {
    return save(() => api.setBoardGroup(board.id, change.groupId), t(change.toast));
  }

  body.append(h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
  load();
  return panel;
}
