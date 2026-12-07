// The members panel (pizarra-frontend.md, section 15; mockup Members.dc.html).
// Dialog or BottomSheet. The host row first; then a form to add a person by
// email, display name and role; then one row per member with a role Selector
// and a remove button. Editors only (the board hides it from viewers, and the
// back end refuses list_members to them).
import { h, newId, spinner } from './dom.js';
import { icon } from '../icons.js';
import { initials } from '../format.js';
import { openPanel, textField } from './panel.js';
import { toast, toastError } from './notices.js';
import { MAX_DISPLAY_NAME, MAX_EMAIL } from '../limits.js';

// role_refused is not here: the person can still view the board (frontend
// section 20), so the panel closes and the board re-reads their role instead.
const LEAVE = new Set(['not_member', 'board_in_trash', 'identity_mismatch', 'not_found']);

// A role Selector. Its option list is a popover the design system puts in
// document.body, which the modal panel makes inert; so it is moved into `home`
// (the panel) and recorded in `layers`, to be dropped on the next render.
function roleSelector(t, value, label, onChange, home, layers) {
  const id = newId('role');
  if (!window.PanaSelector?.attach) {
    // The design system's Selector is missing: a plain select still works.
    const select = h('select', { id },
      ['editor', 'viewer'].map((r) => h('option', { value: r, selected: r === value }, t(`role.${r}`))));
    select.addEventListener('change', () => onChange(select.value));
    return { el: h('span', { className: 'members-role' },
      h('label', { className: 'pana-selector-label', for: id }, label), select), control: null };
  }
  const button = h('button', { id, className: 'pana-selector__value', type: 'button', role: 'combobox' },
    h('span', {}, t(`role.${value}`)));
  const el = h('span', { className: 'members-role' },
    h('label', { className: 'pana-selector-label', for: id }, label),
    h('div', { className: 'pana-selector pana-selector--sm' }, button,
      icon('arrow-down-01', 'pana-icon pana-icon--sm pana-icon--secondary')));
  const options = ['editor', 'viewer'].map((r) => ({ value: r, label: t(`role.${r}`) }));
  const control = window.PanaSelector?.attach(button, options, value, onChange);
  if (control && control.el && home) {
    home.append(control.el);
    layers.push(control.el);
  }
  return { el, control };
}

function avatar(name) {
  return h('span', { className: 'pana-avatar pana-avatar--sm', 'aria-hidden': 'true' },
    h('span', { className: 'pana-avatar__initials' }, initials(name)));
}

export function openMembers({ t, api, board, onLeave, onRoleLost }) {
  const body = h('div', { className: 'members' });
  const panel = openPanel({ title: t('members.title'), body, t, form: false, width: 560 });
  let data = null;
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
      gone = true;
      panel.close();
      onRoleLost?.();
    }
  }

  async function load() {
    if (gone) return;
    try {
      data = await api.listMembers(board.id);
      render();
    } catch (err) {
      fail(err);
    }
  }

  function hostRow() {
    const host = data.members[0];
    const you = data.me === 'host';
    const name = host.display_name || t('members.hostNoName');
    let nameForm = null;
    if (you) {
      const { field, input } = textField({ label: t('members.yourName'), value: host.display_name, maxLength: MAX_DISPLAY_NAME });
      const save = h('button', { type: 'submit', className: 'pana-button pana-button--secondary' }, t('common.save'));
      nameForm = h('form', { className: 'members-hostname', novalidate: true }, field, save);
      nameForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const value = input.value.trim();
        if (!value) { input.focus(); return; }
        save.setAttribute('aria-busy', 'true');
        try {
          await api.setHostName(value);
          toast(t('members.nameSaved'));
          await load();
        } catch (err) {
          fail(err);
        } finally {
          save.removeAttribute('aria-busy');
        }
      });
    }
    return h('li', { className: 'pana-list__item members-row' },
      h('span', { className: 'pana-list__start' }, avatar(name)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, you ? t('members.you', { name }) : name),
        h('span', { className: 'pana-list__description' }, t('members.hostRole')),
        nameForm),
      h('span', { className: 'pana-list__end' }, h('span', { className: 'pana-badge' }, t('role.host'))));
  }

  function memberRow(m) {
    const you = data.me === m.email;
    const { el: roleEl } = roleSelector(t, m.role, t('members.roleOf', { name: m.display_name }), async (role) => {
      try {
        await api.setMember(board.id, m.email, m.display_name, role);
        toast(t(role === 'editor' ? 'members.nowEditor' : 'members.nowViewer', { name: m.display_name }));
        if (you && role === 'viewer') {
          // You made yourself a viewer: the list is closed to you now, so go
          // straight to the board's View only state, without an error Toast.
          gone = true;
          panel.close();
          onRoleLost?.();
          return;
        }
      } catch (err) {
        fail(err);
      }
      await load();
    }, panel.el, layers);
    const remove = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button',
      'aria-label': t('members.remove', { name: m.display_name }) }, icon('delete-02', 'pana-icon pana-icon--sm'));
    window.PanaTooltip?.attach(remove, t('members.remove', { name: m.display_name }));
    remove.addEventListener('click', async () => {
      remove.setAttribute('aria-busy', 'true');
      try {
        await api.removeMember(board.id, m.email);
        toast(t('members.removed', { name: m.display_name }));
        if (you) { leave({ code: 'not_member' }); return; }
        await load();
      } catch (err) {
        remove.removeAttribute('aria-busy');
        fail(err);
      }
    });
    const desc = m.joined ? m.email : t('members.notJoined', { email: m.email });
    return h('li', { className: 'pana-list__item members-row' },
      h('span', { className: 'pana-list__start' }, avatar(m.display_name)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, you ? t('members.you', { name: m.display_name }) : m.display_name),
        h('span', { className: 'pana-list__description' }, desc)),
      h('span', { className: 'pana-list__end members-row__end' }, roleEl, remove));
  }

  function addForm() {
    const email = textField({ label: t('members.email'), type: 'email', maxLength: MAX_EMAIL, autocomplete: 'off' });
    const name = textField({ label: t('members.displayName'), maxLength: MAX_DISPLAY_NAME });
    let role = 'editor';
    const { el: roleEl } = roleSelector(t, role, t('members.role'), (value) => { role = value; }, panel.el, layers);
    const add = h('button', { type: 'submit', className: 'pana-button pana-button--primary' },
      icon('user-add-01', 'pana-icon pana-icon--sm'), t('members.add'));
    const form = h('form', { className: 'members-add', novalidate: true },
      email.field, name.field,
      h('div', { className: 'pana-field' },
        h('div', { className: 'pana-field__labels' }, h('span', { className: 'pana-field__label', 'aria-hidden': 'true' }, t('members.role'))),
        roleEl),
      add);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const addr = email.input.value.trim();
      const display = name.input.value.trim();
      if (!addr) { email.input.focus(); return; }
      if (!display) { name.input.focus(); return; }
      add.setAttribute('aria-busy', 'true');
      try {
        await api.setMember(board.id, addr, display, role);
        toast(t('members.added', { name: display }));
        await load();
      } catch (err) {
        add.removeAttribute('aria-busy');
        fail(err);
      }
    });
    return form;
  }

  function render() {
    for (const layer of layers) layer.remove();
    layers = [];
    const tip = h('button', { type: 'button', className: 'pana-infotip', 'aria-label': t('members.shareAbout'),
      'data-pana-infotip': t('members.shareTip') }, icon('information-circle', ''));
    body.replaceChildren(
      h('div', { className: 'members-section' },
        h('h3', { className: 'members-heading' }, t('members.addTitle'), tip),
        addForm()),
      h('ul', { className: 'pana-list pana-list--divided members-list', role: 'list', 'aria-label': t('members.title') },
        hostRow(), data.members.slice(1).map(memberRow)));
    window.PanaInfoTip?.init(body);
  }

  body.append(h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
  load();
  return panel;
}
