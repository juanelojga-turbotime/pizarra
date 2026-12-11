// Steps inside one Dialog or BottomSheet (People and its Groups view): never
// a Dialog on top (whiteboard-product.md 6.7; issue #184). Two helpers:
// - confirmStep: one question before an action that is hard to undo. The body
//   and footer turn into the question with Cancel and the action; the header
//   names it and its back arrow is Cancel; Escape is Cancel too. The caller
//   draws its view again afterwards.
// - nameForm: a name field with Save and Cancel where the name is (a person's
//   row, a Group's row, the footer for a new Group). An empty name and
//   `name_taken` show under the field; other errors go to `failed`.
import { h, newId } from './dom.js';
import { textField } from './panel.js';
import { errorText } from './notices.js';

// confirmStep({t, panel, body, footer, title, text, confirmLabel, destructive})
// -> Promise<boolean>. `panel` is openPanel's handle (setTitle, setBack, setEscape).
export function confirmStep({ t, panel, body, footer, title, text, confirmLabel, destructive = true }) {
  return new Promise((resolve) => {
    const hadForm = panel.el.dataset.purpose === 'form';
    panel.el.dataset.purpose = 'form'; // a click on the scrim must not answer for them
    const cancel = h('button', { type: 'button', className: 'pana-button pana-button--secondary steps-cancel' },
      t('common.cancel'));
    const ok = h('button', { type: 'button',
      className: `pana-button ${destructive ? 'pana-button--destructive' : 'pana-button--primary'} steps-confirm` },
    confirmLabel);
    let done = false;
    const finish = (yes) => {
      if (done) return;
      done = true;
      panel.setEscape(null);
      panel.setBack(null);
      if (!hadForm) delete panel.el.dataset.purpose;
      if (yes) ok.setAttribute('aria-busy', 'true'); // until the caller draws its view again
      resolve(yes);
    };
    cancel.addEventListener('click', () => finish(false));
    ok.addEventListener('click', () => finish(true));
    panel.setTitle(title);
    panel.setBack(() => finish(false), t('common.back'));
    panel.setEscape(() => finish(false));
    const textId = newId('steps-text');
    body.replaceChildren(h('p', { className: 'steps-question', id: textId }, text));
    panel.el.setAttribute('aria-describedby', textId);
    // Cancel first, the action after it: in the BottomSheet's column the red
    // Button sits under Cancel, never on top (issue #184, item 19).
    footer.replaceChildren(cancel, ok);
    footer.hidden = false;
    setTimeout(() => cancel.focus(), 50);
  }).finally(() => panel.el.removeAttribute('aria-describedby'));
}

// nameForm({t, panel, label, value, maxLength, submitLabel, helper, save,
// onDone, failed}) -> the <form>. `save(name)` may throw an ApiError.
// `onDone(saved)`: after Save worked, or Cancel / Escape (saved false).
export function nameForm({ t, panel, label, value = '', maxLength, submitLabel, helper = '', save, onDone, failed }) {
  const { field, input } = textField({ label, value, maxLength, autofocus: true });
  const status = h('p', { className: 'pana-field__status pana-field__status--error', hidden: true, id: newId('status') });
  field.append(status);
  if (helper) field.append(h('p', { className: 'pana-field__status' }, helper));
  const box = input.parentElement;
  const submit = h('button', { type: 'submit', className: 'pana-button pana-button--primary' }, submitLabel);
  const cancel = h('button', { type: 'button', className: 'pana-button pana-button--secondary' }, t('common.cancel'));
  const form = h('form', { className: 'steps-name-form', novalidate: true, id: newId('form') }, field,
    h('div', { className: 'steps-name-form__buttons' }, cancel, submit));
  // Another name field may be open (a row's and the footer's), or one may have
  // just been replaced without ending: only the panel's own `form` counts.
  const otherForms = () => [...panel.el.querySelectorAll('.steps-name-form')].filter((f) => f !== form);
  const hadForm = panel.el.dataset.purpose === 'form' && !otherForms().length;
  panel.el.dataset.purpose = 'form'; // a click on the scrim must not lose the name
  let over = false;
  const end = (saved) => {
    if (over) return;
    over = true;
    if (!hadForm && !otherForms().length) delete panel.el.dataset.purpose;
    onDone?.(saved);
  };
  const showError = (text) => {
    status.textContent = text;
    status.hidden = false;
    box.classList.add('pana-text-input--error');
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', status.id);
    input.focus();
  };
  cancel.addEventListener('click', () => end(false));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); }
  });
  input.addEventListener('input', () => {
    status.hidden = true;
    box.classList.remove('pana-text-input--error');
    input.removeAttribute('aria-invalid');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) { showError(t('common.nameEmpty')); return; }
    if (submit.getAttribute('aria-busy')) return;
    submit.setAttribute('aria-busy', 'true');
    try {
      await save(name);
    } catch (err) {
      submit.removeAttribute('aria-busy');
      if (err?.code === 'name_taken') showError(errorText(t, err));
      else failed?.(err);
      return;
    }
    end(true);
  });
  setTimeout(() => { input.focus(); input.select(); }, 50);
  return form;
}
