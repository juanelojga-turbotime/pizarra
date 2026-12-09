// The members panel (whiteboard-frontend.md, section 15; mockup Members.dc.html).
// Dialog or BottomSheet. Everyone on the board can open it; only the owner, the
// board's Group managers and the admin see the controls. The admin row first,
// then a fixed row per Group manager of the board's Group, "Can manage (Group)"
// (issue #78), then the owner, then the rest.
// People are picked by name from the People list and the host's Circle (a
// Typeahead over list_people). A Circle pick joins People and the board in one
// add_circle_member event, named by an opaque circle key, never the email.
// Rows show names, never an email, and calls name people by their person id.
// A Group manager's row shows their members-row role, if any, with remove and
// "Make owner" then. Each other row has a role Selector, remove, and "Make owner" (any member),
// which asks first and hands the board over.
import { h, newId, spinner } from './dom.js';
import { icon } from '../icons.js';
import { initials } from '../format.js';
import { openPanel } from './panel.js';
import { confirmAction } from './confirm.js';
import { toast, toastError } from './notices.js';
import { baseColor } from '../colors.js';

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

function roleSelector(t, value, label, onChange, home, layers) {
  const id = newId('role');
  const roles = ['editor', 'viewer'];
  if (!window.PanaSelector?.attach) {
    // The design system's Selector is missing: a plain select still works.
    const select = h('select', { id },
      roles.map((r) => h('option', { value: r, selected: r === value }, t(`role.${r}`))));
    select.addEventListener('change', () => onChange(select.value));
    return h('span', { className: 'members-role' },
      h('label', { className: 'pana-selector-label', for: id }, label), select);
  }
  const button = h('button', { id, className: 'pana-selector__value', type: 'button', role: 'combobox' },
    h('span', {}, t(`role.${value}`)));
  const el = h('span', { className: 'members-role' },
    h('label', { className: 'pana-selector-label', for: id }, label),
    h('div', { className: 'pana-selector pana-selector--sm' }, button,
      icon('arrow-down-01', 'pana-icon pana-icon--sm pana-icon--secondary')));
  const control = window.PanaSelector.attach(button, roles.map((r) => ({ value: r, label: t(`role.${r}`) })), value, onChange);
  keep(control?.el, home, layers);
  return el;
}

function avatar(name, key, color) {
  const c = color || (key ? baseColor(key) : '');
  const tint = c ? ` board-who__avatar board-who__avatar--${c}` : '';
  return h('span', { className: `pana-avatar pana-avatar--sm${tint}`, 'aria-hidden': 'true' },
    h('span', { className: 'pana-avatar__initials' }, initials(name)));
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
export function candidates(people, members, query, circle = []) {
  // A Group manager with no members row can still be added, so the owner can
  // then hand them the board (set_owner needs a members row).
  const on = new Set(members.filter((m) => !(m.group_manager && !m.member)).map((m) => m.id).filter(Boolean));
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

// role: the caller's role on the board. onRoleChanged: the caller's own role
// changed here (handed the board over), so the board re-reads it.
export function openMembers({ t, api, board, role, onLeave, onRoleChanged }) {
  const canManage = role === 'owner' || role === 'group_manager' || role === 'admin';
  // The Host owner's own Circle is "your Circle"; any other admin's is the Host
  // owner's (issue #122). list_members' `me` is "admin" for the Host owner only.
  const hostOwner = () => data?.me === 'admin';
  const body = h('div', { className: 'members' });
  const panel = openPanel({ title: t('members.title'), body, t, form: false, width: 560 });
  let data = null;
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
    if (err.code === 'role_refused') {
      // No longer the owner (handed over elsewhere): the board re-reads the role.
      gone = true;
      panel.close();
      onRoleChanged?.();
    }
  }

  async function load() {
    if (gone) return;
    try {
      const [members, list] = await Promise.all([
        api.listMembers(board.id),
        canManage ? api.listPeople() : Promise.resolve({ people: [] }),
      ]);
      data = members;
      people = list.people;
      circle = list.circle || [];
      circleOk = list.circle_ok !== false;
      render();
    } catch (err) {
      fail(err);
    }
  }

  // Someone who opened Whiteboard but has not typed a name yet has none to show.
  const nameOf = (m) => m.display_name || t('members.noName');

  function adminRow(m) {
    const you = data.me === 'admin';
    const name = m.display_name || t('members.adminNoName');
    return h('li', { className: 'pana-list__item members-row' },
      h('span', { className: 'pana-list__start' }, avatar(name, 'admin')),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, you ? t('members.you', { name }) : name),
        h('span', { className: 'pana-list__description' }, t(m.owner ? 'members.adminOwner' : 'members.adminRole'))),
      h('span', { className: 'pana-list__end' }, h('span', { className: 'pana-badge pana-badge--purple' }, t('role.admin'))));
  }

  function badge(m) {
    const cls = { owner: ' pana-badge--green', editor: ' pana-badge--blue' }[m.role] || '';
    return h('span', { className: `pana-badge${cls}` }, t(`role.${m.role}`));
  }

  async function makeOwner(m) {
    const name = nameOf(m);
    const yes = await confirmAction({ t, title: t('members.makeOwnerTitle', { name }),
      text: t('members.makeOwnerText', { name }), confirmLabel: t('members.makeOwner') });
    if (!yes || gone) return;
    try {
      await api.setOwner(board.id, m.id);
      toast(t('members.nowOwner', { name }));
      if (role === 'owner') {
        // I handed my board over: I am an editor now, and the panel loses its controls.
        gone = true;
        panel.close();
        onRoleChanged?.();
        return;
      }
    } catch (err) {
      fail(err);
    }
    await load();
  }

  // Takes `m`'s members row off the board.
  function removeButton(m, name) {
    const remove = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button',
      'aria-label': t('members.remove', { name }) }, icon('delete-02', 'pana-icon pana-icon--sm'));
    window.PanaTooltip?.attach(remove, t('members.remove', { name }));
    remove.addEventListener('click', async () => {
      remove.setAttribute('aria-busy', 'true');
      try {
        await api.removeMember(board.id, m.id);
        toast(t('members.removed', { name }));
        await load();
      } catch (err) {
        remove.removeAttribute('aria-busy');
        fail(err);
      }
    });
    return remove;
  }

  // A Group manager of the board's Group: fixed like the admin row, no role
  // Selector. When they also have a members row (`member`), its role shows in
  // the description, and the row offers remove (that members row only) and
  // "Make owner", since set_owner needs one.
  function groupManagerRow(m) {
    const you = data.me === m.id;
    const name = nameOf(m);
    const end = h('span', { className: 'pana-list__end members-row__end' },
      h('span', { className: 'pana-badge pana-badge--green' }, t('role.group_manager')));
    if (canManage && m.member && !you) {
      end.append(removeButton(m, name));
      const more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button',
        'aria-label': t('members.moreFor', { name }) }, icon('more-horizontal', 'pana-icon pana-icon--sm'));
      const menu = window.PanaMenu?.attach(more, [{ label: t('members.makeOwner'), value: 'owner' }],
        () => makeOwner(m), { align: 'end' });
      keep(menu?.el, panel.el, layers);
      end.append(more);
    }
    const lines = [t('members.groupManager', { group: m.group_name || '' })];
    if (m.member && m.member_role) lines.push(t(`role.${m.member_role}`));
    if (!m.joined) lines.push(t('members.notJoined'));
    return h('li', { className: 'pana-list__item members-row members-row--group' },
      h('span', { className: 'pana-list__start' }, avatar(name)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, you ? t('members.you', { name }) : name),
        h('span', { className: 'pana-list__description' }, lines.join(' · '))),
      end);
  }

  function memberRow(m) {
    if (m.group_manager) return groupManagerRow(m);
    const you = data.me === m.id;
    const name = nameOf(m);
    // `manager` now means "manages some Group", not this board's: not shown (issue #76).
    const desc = m.joined ? '' : t('members.notJoined');
    const end = h('span', { className: 'pana-list__end members-row__end' });
    if (!canManage || m.owner) {
      end.append(badge(m));
    } else {
      end.append(roleSelector(t, m.role, t('members.roleOf', { name }), async (value) => {
        try {
          await api.setMember(board.id, m.id, value);
          toast(t(value === 'editor' ? 'members.nowEditor' : 'members.nowViewer', { name }));
        } catch (err) {
          fail(err);
        }
        await load();
      }, panel.el, layers));
      end.append(removeButton(m, name));
      // Any member can receive the board since 0.14.0 (issue #76).
      const more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button',
        'aria-label': t('members.moreFor', { name }) }, icon('more-horizontal', 'pana-icon pana-icon--sm'));
      const menu = window.PanaMenu?.attach(more, [{ label: t('members.makeOwner'), value: 'owner' }],
        () => makeOwner(m), { align: 'end' });
      keep(menu?.el, panel.el, layers);
      end.append(more);
    }
    return h('li', { className: 'pana-list__item members-row' },
      h('span', { className: 'pana-list__start' }, avatar(name, m.id, m.color)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, you ? t('members.you', { name }) : name),
        desc ? h('span', { className: 'pana-list__description' }, desc) : null),
      end);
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
      const fromCircle = t(hostOwner() ? 'members.fromCircle' : 'members.fromAdminCircle');
      const found = candidates(people, data.members, q, circle).slice(0, 50)
        .map((p) => ({ label: nameOf(p),
          description: p.fromCircle ? fromCircle : (p.joined ? '' : t('members.notJoined')), value: p.id }));
      return found;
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
        toast(t('members.added', { name: person ? nameOf(person) : t('members.noName') }));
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
    const [admin, ...rest] = data.members;
    const parts = [];
    if (canManage) {
      const tip = h('button', { type: 'button', className: 'pana-infotip', 'aria-label': t('members.shareAbout'),
        'data-pana-infotip': t('members.shareTip') }, icon('information-circle', ''));
      // The hint sits above the field, so the suggestions list never covers it.
      parts.push(h('div', { className: 'members-section' },
        h('h3', { className: 'members-heading' }, t('members.addTitle'), tip),
        h('p', { className: 'members-hint members-hint--top' }, hostOwner() ? t('members.addFromCircle')
          : admin.display_name ? t('members.askAdmin', { admin: admin.display_name }) : t('members.askAdminNoName')),
        addForm(),
        circleOk ? null : h('p', { className: 'members-hint', role: 'status' }, t('members.circleDown'))));
    }
    parts.push(h('ul', { className: 'pana-list pana-list--divided members-list', role: 'list', 'aria-label': t('members.title') },
      adminRow(admin), rest.map(memberRow)));
    body.replaceChildren(...parts);
    window.PanaInfoTip?.init(body);
  }

  body.append(h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
  load();
  return panel;
}
