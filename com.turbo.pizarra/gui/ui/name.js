// "Your name" (whiteboard-frontend.md, section 15): a fallback for when
// list_boards answers my_name: null for a guest. Since issue #65 the back end
// names every guest from the Circle or their email, so this should not show.
// Names come only from the People list, so it cannot be skipped: no Cancel,
// and Escape does not close it.
import { h, newId } from './dom.js';
import { openPanel, textField } from './panel.js';
import { toastError } from './notices.js';
import { MAX_DISPLAY_NAME } from '../limits.js';

export function askMyName({ t, api, onDone }) {
  const { field, input } = textField({ label: t('name.label'), maxLength: MAX_DISPLAY_NAME, autofocus: true });
  const submit = h('button', { type: 'submit', className: 'pana-button pana-button--primary' }, t('name.continue'));
  const form = h('form', { className: 'panel-form', novalidate: true, id: newId('form') },
    h('p', { className: 'panel-text' }, t('name.helper')), field);
  submit.setAttribute('form', form.id);
  const panel = openPanel({ title: t('name.title'), body: form, footer: [submit], t, form: true });
  // No way out but a name: hide the close button and ignore Escape.
  panel.el.querySelector('[data-dialog-close], [data-sheet-close]')?.remove();
  panel.el.addEventListener('cancel', (e) => e.preventDefault());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    submit.setAttribute('aria-busy', 'true');
    try {
      await api.setMyName(name);
      panel.close();
      onDone(name);
    } catch (err) {
      toastError(t, err);
    } finally {
      submit.removeAttribute('aria-busy');
    }
  });
  setTimeout(() => input.focus(), 50);
  return panel;
}
