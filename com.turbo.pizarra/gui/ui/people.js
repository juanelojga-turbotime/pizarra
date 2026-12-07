// The People list, the admin's own screen (pizarra-frontend.md, section 15).
// Dialog or BottomSheet from the board list. The admin's own name at the top;
// then one row per person: name, the email as a second line (the one place the
// email shows, to tell two people apart), "Not joined yet", a Manager Switch, and
// a Dropdown with rename and remove. Calls name people by their person id.
// "Add from Circle" lists the host's Circle with a checkbox per person not yet
// listed and adds the ones picked: nobody types an email.
import { h, newId, spinner } from './dom.js';
import { icon } from '../icons.js';
import { initials } from '../format.js';
import { askName, openPanel, textField } from './panel.js';
import { confirmAction } from './confirm.js';
import { errorText, toast, toastError } from './notices.js';
import { MAX_DISPLAY_NAME } from '../limits.js';

function avatar(name) {
  return h('span', { className: 'pana-avatar pana-avatar--sm', 'aria-hidden': 'true' },
    h('span', { className: 'pana-avatar__initials' }, initials(name)));
}

// onChanged: the admin's name changed (the board list shows it).
export function openPeople({ t, api, adminName, onChanged }) {
  const nameOf = (p) => p.display_name || t('members.noName');
  const body = h('div', { className: 'people' });
  const add = h('button', { type: 'button', className: 'pana-button pana-button--secondary' },
    icon('user-add-01', 'pana-icon pana-icon--sm'), t('people.fromCircle'));
  const panel = openPanel({ title: t('people.title'), body, footer: [add], t, form: false, width: 560 });
  let people = [];
  let layers = [];
  let name = adminName || '';

  async function load() {
    try {
      people = (await api.listPeople()).people;
      render();
    } catch (err) {
      toastError(t, err);
    }
  }

  function nameForm() {
    const { field, input } = textField({ label: t('people.adminName'), value: name, maxLength: MAX_DISPLAY_NAME });
    const save = h('button', { type: 'submit', className: 'pana-button pana-button--secondary' }, t('common.save'));
    const form = h('form', { className: 'people-admin', novalidate: true }, field, save);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const value = input.value.trim();
      if (!value) { input.focus(); return; }
      save.setAttribute('aria-busy', 'true');
      try {
        await api.setAdminName(value);
        name = value;
        toast(t('members.nameSaved'));
        onChanged?.();
      } catch (err) {
        toastError(t, err);
      } finally {
        save.removeAttribute('aria-busy');
      }
    });
    return form;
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

  function row(p) {
    const who = nameOf(p);
    const swId = newId('manager');
    const sw = h('input', { type: 'checkbox', role: 'switch', className: 'pana-switch pana-switch--sm', id: swId,
      checked: p.manager, 'aria-label': t('people.managerOf', { name: who }) });
    sw.addEventListener('change', () => setManager(p, sw.checked, sw));
    const more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button',
      'aria-label': t('members.moreFor', { name: who }) }, icon('more-horizontal', 'pana-icon pana-icon--sm'));
    const menu = window.PanaMenu?.attach(more, [
      { label: t('people.rename'), value: 'rename' },
      { label: t('people.remove'), value: 'remove', destructive: true },
    ], (value) => (value === 'rename' ? rename(p) : remove(p)), { align: 'end' });
    if (menu?.el) { panel.el.append(menu.el); layers.push(menu.el); }
    return h('li', { className: 'pana-list__item members-row' },
      h('span', { className: 'pana-list__start' }, avatar(who)),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, who),
        h('span', { className: 'pana-list__description' }, p.email)),
      h('span', { className: 'pana-list__end members-row__end' },
        p.joined ? null : h('span', { className: 'pana-badge pana-badge--sm' }, t('people.notJoined')),
        h('label', { className: 'people-manager', for: swId }, h('span', {}, t('people.manager')), sw),
        more));
  }

  function render() {
    for (const layer of layers) layer.remove();
    layers = [];
    const tip = h('button', { type: 'button', className: 'pana-infotip', 'aria-label': t('people.shareAbout'),
      'data-pana-infotip': t('people.shareTip') }, icon('information-circle', ''));
    body.replaceChildren(
      nameForm(),
      h('h3', { className: 'members-heading' }, t('people.listTitle', { n: people.length }), tip),
      people.length
        ? h('ul', { className: 'pana-list pana-list--divided members-list', role: 'list', 'aria-label': t('people.title') },
          people.map(row))
        : h('p', { className: 'members-hint' }, t('people.empty')));
    window.PanaInfoTip?.init(body);
  }

  add.addEventListener('click', () => openCircle({ t, api, onAdded: load }));

  body.append(h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
  load();
  return panel;
}

// "Add from Circle": the host's Circle, a checkbox for each person not yet in the
// People list. One add_person per person picked.
export function openCircle({ t, api, onAdded }) {
  const body = h('div', { className: 'people-circle' }, h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
  const addBtn = h('button', { type: 'button', className: 'pana-button pana-button--primary', 'aria-disabled': 'true' }, t('people.addPicked'));
  const cancel = h('button', { type: 'button', className: 'pana-button pana-button--secondary' }, t('common.cancel'));
  const panel = openPanel({ title: t('people.circleTitle'), body, footer: [cancel, addBtn], t, width: 480 });
  cancel.addEventListener('click', () => panel.close());
  const picked = new Map();

  function sync() {
    if (picked.size) addBtn.removeAttribute('aria-disabled');
    else addBtn.setAttribute('aria-disabled', 'true');
  }

  (async () => {
    let circle;
    try {
      circle = (await api.readCircle()).people;
    } catch (err) {
      body.replaceChildren(h('div', { className: 'pana-banner-frame', role: 'status' },
        h('div', { className: 'pana-banner pana-banner--warning' },
          h('div', { className: 'pana-banner__content' },
            h('div', { className: 'pana-banner__description' }, errorText(t, err))))));
      return;
    }
    const fresh = circle.filter((p) => !p.listed);
    if (!fresh.length) {
      body.replaceChildren(h('p', { className: 'members-hint' }, t(circle.length ? 'people.circleAllListed' : 'people.circleEmpty')));
      return;
    }
    body.replaceChildren(h('ul', { className: 'people-circle__list', role: 'list' }, fresh.map((p) => {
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
    panel.close();
    onAdded?.();
  });
  return panel;
}
