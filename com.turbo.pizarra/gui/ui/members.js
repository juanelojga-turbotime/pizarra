// "Who has access", the members panel (whiteboard-frontend.md, section 15;
// mockup Members.dc.html; step 17). Dialog or BottomSheet, opened by the
// "Members" button and the board menu. Everyone on the board can open it; only
// the Owner, the Host and Admins see the controls, and never on a phone. For
// everyone else it is the same content, read-only.
// - The board's Group at the top: a Group Selector ("No group" first) and the
//   Group's Role ("can view" or "can edit"; set_board_group), a small
//   AvatarGroup of its people, then the Group's people read-only (those with a
//   row of their own, the Host and the Owner are left out: their row decides).
// - The rows: the Host first, then the Owner, both fixed, then each own row by
//   name with a Role Selector (set_member) and remove (remove_member). There is
//   no "Make owner": ownership never moves.
// - Adding a person: a Typeahead over list_people, then the Host's Circle (an
//   add_circle_member event, named by an opaque circle key, never the email).
// Rows show names, never an email, and calls name people by their person id.
import { h, newId, spinner } from './dom.js';
import { icon } from '../icons.js';
import { initial } from '../format.js';
import { openPanel } from './panel.js';
import { toast, toastError } from './notices.js';
import { baseColor } from '../colors.js';
import { memberRow as avatarsOf } from './list.js';

const LEAVE = new Set(['not_member', 'board_in_trash', 'identity_mismatch', 'not_found']);

// The Selector's list, a Dropdown's menu and the Typeahead's list are layers the
// design system opens in document.body, which the modal panel makes inert; so each
// is moved into `home` (the panel) and recorded in `layers`, dropped on re-render.
function keep(el, home, layers) {
  if (el && home) {
    home.append(el);
    layers.push(el);
  }
}

// A small Selector: `options` [{value, label}], or the two Roles by default.
function roleSelector(t, value, label, onChange, home, layers, options = null) {
  const id = newId('role');
  const opts = options || groupRoleOptions(t).reverse();
  const roles = opts.map((o) => o.value);
  const labelOf = (v) => opts.find((o) => o.value === v)?.label || '';
  if (!window.PanaSelector?.attach) {
    // The design system's Selector is missing: a plain select still works.
    const select = h('select', { id },
      opts.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label)));
    select.addEventListener('change', () => onChange(select.value));
    return h('span', { className: 'members-role' },
      h('label', { className: 'pana-selector-label', for: id }, label), select);
  }
  const button = h('button', { id, className: 'pana-selector__value', type: 'button', role: 'combobox' },
    h('span', {}, labelOf(value)));
  const el = h('span', { className: 'members-role' },
    h('label', { className: 'pana-selector-label', for: id }, label),
    h('div', { className: 'pana-selector pana-selector--sm' }, button,
      icon('arrow-down-01', 'pana-icon pana-icon--sm pana-icon--secondary')));
  const control = window.PanaSelector.attach(button, opts, value, onChange);
  keep(control?.el, home, layers);
  return el;
}

function avatar(name, key, color) {
  const c = color || (key ? baseColor(key) : '');
  const tint = c ? ` board-who__avatar board-who__avatar--${c}` : '';
  return h('span', { className: `pana-avatar pana-avatar--sm${tint}`, 'aria-hidden': 'true' },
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
export const circleRow = (c) => ({ id: `circle:${c.key}`, key: c.key, display_name: c.display_name, fromCircle: true });

// The people who can still be added: the People list first, then the Circle
// people who are not in it yet, minus who is on the board.
// The search is by name only, ignoring case and accents.
// list_members gives the Host, the Owner and own rows only, so someone with
// access only through the board's Group can still get a row of their own,
// which then decides their Role.
export function candidates(people, members, query, circle = []) {
  const on = new Set(members.map((m) => m.id).filter(Boolean));
  const q = fold(query).trim();
  return [...people.filter((p) => !on.has(p.id)), ...circle.map(circleRow)]
    .filter((p) => !q || fold(p.display_name).includes(q));
}

// Add pressed with a typed name and nothing picked: the one match, or the one
// whose whole name is what was typed ("Ana" beside "Dana Vélez"). Else null.
export function typedPick(found, query) {
  if (found.length === 1) return found[0];
  const q = fold(query).trim();
  const exact = found.filter((p) => fold(p.display_name).trim() === q);
  return q && exact.length === 1 ? exact[0] : null;
}

// The toast for Add with nobody picked. "No one matches" only when the name
// matches nobody in the People list (members of the board included) or the Circle.
export function pickMessage(people, query, circle = []) {
  const q = fold(query).trim();
  if (q && ![...people, ...circle].some((p) => fold(p.display_name).includes(q))) return 'members.noMatch';
  return 'members.pickSomeone';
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

// The Role entries, for the Group and for a person: "can view" and "can edit".
// "Who has access" names a Role one way only (issue #184, item 11; glossary:
// Editor is "can edit", Viewer is "can view").
export function groupRoleOptions(t) {
  return [{ value: 'viewer', label: t('members.groupView') }, { value: 'editor', label: t('members.groupEdit') }];
}

// What a pick in the Group Selectors sends to set_board_group, or null when
// nothing changed. `pick`: {group: id or ''} or {role: 'viewer'|'editor'}.
// Another Group always starts at "can view", whatever the last one had: its
// people must not get "can edit" by surprise (issue #184, bug 3). Only the Role
// Selector gives "can edit". `toast`: the key of the Toast that says what
// changed (issue #184, item 21). No DOM: tests import it.
export function groupChange(group, pick) {
  const currentId = group?.id || '';
  const currentRole = group?.role === 'editor' ? 'editor' : 'viewer';
  if (pick && 'group' in pick) {
    const id = pick.group || '';
    if (id === currentId) return null;
    return { groupId: id, groupRole: 'viewer', toast: 'members.groupSaved' };
  }
  if (!group || !pick || pick.role === currentRole) return null;
  return { groupId: currentId, groupRole: pick.role === 'editor' ? 'editor' : 'viewer', toast: 'members.groupRoleSaved' };
}

// The top line for someone who cannot change it: "Group: Design · can view",
// or "No group". No DOM: tests import it.
export function groupLine(t, group) {
  if (!group) return t('group.none');
  return t('members.groupLine', { group: group.name,
    role: t(group.role === 'editor' ? 'members.groupEdit' : 'members.groupView') });
}

// The Group's people shown read-only under the Selectors: everyone in the
// Group except the Owner and the Host. Someone with a row of their own stays,
// with `ownRole` set to that row's Role, so the Owner still sees they are in
// the Group (issue #185); their row below decides their Role. No DOM: tests
// import it.
export function groupPeopleShown(data) {
  const group = data?.group;
  if (!group) return [];
  const members = data.members || [];
  const fixed = new Set(members.filter((m) => m.owner || m.host).map((m) => m.id).filter(Boolean));
  const rows = new Map(members.filter((m) => !m.owner && !m.host && m.id).map((m) => [m.id, m.role]));
  return (group.people || []).filter((p) => !fixed.has(p.id))
    .map((p) => ({ ...p, ownRole: p.own_row || rows.has(p.id) ? (rows.get(p.id) || null) : null }));
}

// The line under a person in the Group's read-only list: the Group's Role, or
// "own row: can edit" when their own row decides (issue #185). No DOM.
export function groupPersonLine(t, person, groupRole) {
  const role = person.ownRole
    ? t('members.ownRow', { role: t(person.ownRole === 'editor' ? 'members.groupEdit' : 'members.groupView') })
    : t(groupRole === 'editor' ? 'members.groupEdit' : 'members.groupView');
  return person.joined ? role : `${role} · ${t('members.notJoined')}`;
}

// The Toast after adding a person: it says their own Role beats the Group's
// when they are in the board's Group (issue #185). No DOM.
export function addedMessage(t, data, person, name) {
  const inGroup = !!person?.id && (data?.group?.people || []).some((p) => p.id === person.id);
  return t(inGroup ? 'members.addedOverGroup' : 'members.added', { name });
}

// The rows, in list_members' order: the Host, the Owner (when not the Host),
// then own rows. Each says what it shows: `kind` ('host', 'owner' or 'row'),
// and for a row whether it gets a Role Selector and a remove button. Never a
// remove button on the caller's own row. No DOM: tests import it.
export function accessRows(data, { canChange = false } = {}) {
  return (data?.members || []).map((m) => {
    const kind = m.host ? 'host' : m.owner ? 'owner' : 'row';
    const you = m.host ? data.me === 'admin' : !!m.id && m.id === data.me;
    const editable = canChange && kind === 'row';
    return { member: m, kind, you, selector: editable, remove: editable && !you };
  });
}

// The hint above "Add a person": the Host connects and shares in Pana; anyone
// else asks the Host, by name. No DOM: tests import it.
export function addHint(t, { isHost, hostName }) {
  if (isHost) return t('members.hostHint');
  return hostName ? t('members.askHost', { host: hostName }) : t('members.askHostNoName');
}

// role: the caller's Role on the board. phone: the read-only phone view.
// onRoleChanged: the caller lost the right to change it here (an Admin
// unmarked, say), so the board re-reads the Role. onClose(changed): the panel
// closed, and whether anything was changed in it; the board list uses it to
// load again when it was opened from a card's menu (issue #185).
export function openMembers({ t, api, board, role, phone = false, onLeave, onRoleChanged, onClose }) {
  const canManage = canChangeAccess(role, { phone });
  // list_members' `me` is "admin" for the Host only.
  const isHost = () => data?.me === 'admin';
  const body = h('div', { className: 'members' });
  let changed = false;
  let closed = false;
  // Closed by an error (leave or fail), onLeave or onRoleChanged already
  // reloads, so onClose is not called a second time.
  const panel = openPanel({ title: t('members.title'), body, t, form: false, width: 560,
    onClose: () => { closed = true; if (!gone) onClose?.(changed); } });
  let data = null;
  let groups = [];
  let people = [];
  let circle = [];
  let circleOk = true;
  let layers = [];
  let gone = false; // closed by an error: later answers are ignored

  function leave(err) {
    gone = true;
    panel.close();
    onLeave(err);
  }
  function fail(err) {
    if (gone) return;
    if (LEAVE.has(err.code)) { leave(err); return; }
    toastError(t, err);
    if (err.code === 'role_refused' || err.code === 'host_only') {
      // No longer allowed to change it: the board re-reads the Role.
      gone = true;
      panel.close();
      onRoleChanged?.();
    }
  }

  async function load() {
    if (gone) return;
    try {
      const [members, list, groupList] = await Promise.all([
        api.listMembers(board.id),
        canManage ? api.listPeople() : Promise.resolve({ people: [] }),
        // The Group picker's names; the panel still works without them.
        canManage ? api.listGroups().catch(() => ({ groups: [] })) : Promise.resolve({ groups: [] }),
      ]);
      data = members;
      people = list.people || [];
      circle = list.circle || [];
      circleOk = list.circle_ok !== false;
      groups = groupList.groups || [];
      render();
    } catch (err) {
      fail(err);
    }
  }

  // Someone who opened Whiteboard but has not typed a name yet has none to show.
  const nameOf = (m) => m.display_name || t('members.noName');
  const hostName = () => (data.members || []).find((m) => m.host)?.display_name || '';

  function badge(roleName) {
    const cls = { owner: ' pana-badge--green', editor: ' pana-badge--blue', host: ' pana-badge--purple' }[roleName] || '';
    const key = { host: 'members.host', owner: 'role.owner', editor: 'members.groupEdit', viewer: 'members.groupView' }[roleName]
      || `role.${roleName}`;
    return h('span', { className: `pana-badge${cls}` }, t(key));
  }

  // Takes `m`'s own row off the board; Group access, if any, stays.
  function removeButton(m, name) {
    const remove = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button',
      'aria-label': t('members.remove', { name }) }, icon('delete-02', 'pana-icon pana-icon--sm'));
    const tip = window.PanaTooltip?.attach(remove, t('members.remove', { name }));
    keep(tip?.el, panel.el, layers);
    remove.addEventListener('click', async () => {
      remove.setAttribute('aria-busy', 'true');
      try {
        await api.removeMember(board.id, m.id);
        changed = true;
        // No AlertDialog (never a Dialog on top of this one): Undo gives the
        // row back with the Role it had (issue #185).
        toast(t('members.removed', { name }), { action: t('common.undo'), duration: 8000, onAction: async () => {
          try {
            await api.setMember(board.id, m.id, m.role);
          } catch (err) {
            fail(err);
            if (!closed) await load();
            return;
          }
          // Undo after the panel closed: tell the board list, which would
          // still show the row as removed.
          if (closed) onClose?.(true);
          else await load();
        } });
        await load();
      } catch (err) {
        remove.removeAttribute('aria-busy');
        fail(err);
      }
    });
    return remove;
  }

  function row({ member: m, kind, you, selector, remove }) {
    const name = kind === 'host' ? (m.display_name || t('members.adminNoName')) : nameOf(m);
    const end = h('span', { className: 'pana-list__end members-row__end' });
    if (kind === 'host') {
      end.append(badge('host'));
      if (m.owner) end.append(badge('owner'));
    } else if (kind === 'owner') {
      end.append(badge('owner'));
    } else if (!selector) {
      end.append(badge(m.role));
    } else {
      end.append(roleSelector(t, m.role, t('members.roleOf', { name }), async (value) => {
        try {
          await api.setMember(board.id, m.id, value);
          changed = true;
          toast(t(value === 'editor' ? 'members.nowEditor' : 'members.nowViewer', { name }));
        } catch (err) {
          fail(err);
        }
        await load();
      }, panel.el, layers));
      if (remove) end.append(removeButton(m, name));
    }
    const desc = kind !== 'host' && !m.joined ? t('members.notJoined') : '';
    return h('li', { className: 'pana-list__item members-row' },
      h('span', { className: 'pana-list__start' }, avatar(name, kind === 'host' ? 'admin' : null, m.color)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, you ? t('members.you', { name }) : name),
        desc ? h('span', { className: 'pana-list__description' }, desc) : null),
      end);
  }

  // A small AvatarGroup of the Group's people ("Juan +5"), names in the Tooltip.
  function groupAvatars(group) {
    const full = groups.find((g) => g.id === group.id);
    const list = (full?.people || group.people || []).map((p) => ({ name: p.display_name, color: p.color }));
    const shown = avatarsOf(t, list);
    if (!shown) return null;
    const items = shown.avatars.map((p) => h('span', { className: `pana-avatar board-who__avatar board-who__avatar--${p.color}` },
      h('span', { className: 'pana-avatar__initials' }, p.initial)));
    if (shown.more) items.push(h('span', { className: 'pana-avatar-group__more' }, shown.more.text));
    const el = h('div', { className: 'pana-avatar-group pana-avatar-group--sm members-group__avatars',
      role: 'img', 'aria-label': shown.tip }, items);
    const tip = window.PanaTooltip?.attach(el, shown.tip);
    keep(tip?.el, panel.el, layers);
    return el;
  }

  async function saveGroup(change) {
    if (!change) return;
    try {
      await api.setBoardGroup(board.id, change.groupId, change.groupRole);
      changed = true;
      toast(t(change.toast));
    } catch (err) {
      fail(err);
    }
    await load();
  }

  // The board's Group, at the top: Selectors for those who can change it,
  // plain text for everyone else; then the Group's people, read-only.
  function groupSection() {
    const group = data.group || null;
    const role = group?.role === 'editor' ? 'editor' : 'viewer';
    const parts = [];
    if (canManage) {
      const pickers = h('div', { className: 'members-group__pickers' },
        roleSelector(t, group?.id || '', t('members.group'), (value) => saveGroup(groupChange(group, { group: value })),
          panel.el, layers, groupOptions(t, groups, group)));
      if (group) {
        pickers.append(roleSelector(t, role, t('members.groupRole'), (value) => saveGroup(groupChange(group, { role: value })),
          panel.el, layers, groupRoleOptions(t)));
        const avatars = groupAvatars(group);
        if (avatars) pickers.append(avatars);
      }
      parts.push(pickers);
    } else {
      const line = h('p', { className: 'members-group__line' }, groupLine(t, group));
      parts.push(group ? h('div', { className: 'members-group__pickers' }, line, groupAvatars(group)) : line);
    }
    const shown = groupPeopleShown(data);
    if (group && shown.length) {
      parts.push(h('ul', { className: 'pana-list members-list members-group__people', role: 'list',
        'aria-label': t('members.groupPeople', { group: group.name }) },
      shown.map((p) => h('li', { className: 'pana-list__item members-row' },
        h('span', { className: 'pana-list__start' }, avatar(nameOf(p), null, p.color)),
        h('span', { className: 'pana-list__content' },
          h('span', { className: 'pana-list__title' }, p.id && p.id === data.me ? t('members.you', { name: nameOf(p) }) : nameOf(p)),
          h('span', { className: 'pana-list__description' }, groupPersonLine(t, p, role)))))));
    }
    return h('div', { className: 'members-section members-group' },
      h('h3', { className: 'members-heading' }, t('members.group')), ...parts.filter(Boolean));
  }

  function addForm() {
    let picked = null;
    let role = 'editor';
    const inputId = newId('people');
    const input = h('input', { className: 'pana-typeahead__input', type: 'search', role: 'combobox',
      'aria-expanded': 'false', 'aria-autocomplete': 'list', id: inputId, placeholder: ' ', autocomplete: 'off' });
    const list = h('div', { className: 'pana-typeahead__list', role: 'listbox', 'aria-label': t('members.suggestions'), hidden: true });
    const box = h('div', { className: 'pana-typeahead members-pick' },
      icon('search-01', 'pana-typeahead__icon'), input, list);
    window.PanaTypeahead?.attach(box, (q) => {
      const fromCircle = t(isHost() ? 'members.fromYourCircle' : 'members.fromHostCircle');
      return candidates(people, data.members, q, circle).slice(0, 50)
        .map((p) => ({ label: nameOf(p),
          description: p.fromCircle ? fromCircle : (p.joined ? '' : t('members.notJoined')), value: p.id }));
    }, (item) => { picked = item.value; });
    input.addEventListener('input', () => { picked = null; });
    const roleEl = roleSelector(t, role, t('members.role'), (value) => { role = value; }, panel.el, layers);
    const add = h('button', { type: 'submit', className: 'pana-button pana-button--primary' },
      icon('user-add-01', 'pana-icon pana-icon--sm'), t('members.add'));
    const form = h('form', { className: 'members-add', novalidate: true },
      h('div', { className: 'pana-field' },
        h('div', { className: 'pana-field__labels' }, h('label', { className: 'pana-field__label', for: inputId }, t('members.person'))),
        box),
      h('div', { className: 'pana-field' },
        h('div', { className: 'pana-field__labels' }, h('span', { className: 'pana-field__label', 'aria-hidden': 'true' }, t('members.role'))),
        roleEl),
      add);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!picked) {
        // Typed a name that matches exactly one person: take it.
        picked = typedPick(candidates(people, data.members, input.value, circle), input.value)?.id || null;
      }
      if (!picked) {
        input.focus();
        toast(t(pickMessage(people, input.value, circle), { q: input.value.trim() }));
        return;
      }
      const person = candidates(people, data.members, '', circle).find((p) => p.id === picked);
      add.setAttribute('aria-busy', 'true');
      try {
        if (person?.fromCircle) await api.addCircleMember(board.id, person.key, role);
        else await api.setMember(board.id, picked, role);
        changed = true;
        toast(addedMessage(t, data, person, person ? nameOf(person) : t('members.noName')));
        await load();
      } catch (err) {
        add.removeAttribute('aria-busy');
        if (err.code === 'not_in_people' || err.code === 'not_in_circle') { toastError(t, err); await load(); return; }
        fail(err);
      }
    });
    return form;
  }

  function render() {
    for (const layer of layers) layer.remove();
    layers = [];
    const parts = [groupSection()];
    parts.push(h('ul', { className: 'pana-list pana-list--divided members-list', role: 'list', 'aria-label': t('members.title') },
      accessRows(data, { canChange: canManage }).map(row)));
    if (canManage) {
      // The hint sits above the field, so the suggestions list never covers it.
      // One hint only, written out: no info icon saying the same (issue #184, item 13).
      parts.push(h('div', { className: 'members-section' },
        h('h3', { className: 'members-heading' }, t('members.addTitle')),
        h('p', { className: 'members-hint members-hint--top' }, addHint(t, { isHost: isHost(), hostName: hostName() })),
        addForm(),
        circleOk ? null : h('p', { className: 'members-hint', role: 'status' }, t('members.circleDown'))));
    }
    body.replaceChildren(...parts);
  }

  body.append(h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
  load();
  return panel;
}
