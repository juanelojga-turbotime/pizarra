// Dialog on wide screens, BottomSheet on narrow ones (whiteboard-frontend.md,
// section 15). The element is built on open and removed on close.
import { h, newId } from './dom.js';
import { icon } from '../icons.js';
import { NARROW_PX } from '../limits.js';
import { releaseNotices } from './notices.js';

export function isNarrow() {
  return window.innerWidth < NARROW_PX;
}

// openPanel({title, body, footer, t, form, width}) -> {el, close}
// `form`: true for a task (the scrim does not dismiss; Escape and buttons do).
export function openPanel({ title, body, footer = [], t, form = true, width = 480, onClose }) {
  const titleId = newId('panel-title');
  const narrow = isNarrow();
  let el;
  let closed = false;
  const closeLabel = t('common.close');
  if (narrow) {
    el = h('dialog', { className: 'pana-bottom-sheet', 'aria-labelledby': titleId, 'data-height': 'hug',
      'data-purpose': form ? 'form' : null },
    h('div', { className: 'pana-bottom-sheet__panel' },
      h('div', { className: 'pana-bottom-sheet__handle', 'aria-hidden': 'true' }),
      h('div', { className: 'pana-bottom-sheet__header' },
        h('h2', { className: 'pana-bottom-sheet__title', id: titleId }, title),
        h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button pana-bottom-sheet__close',
          'aria-label': closeLabel, 'data-sheet-close': true }, icon('cancel-01', 'pana-icon'))),
      h('div', { className: 'pana-bottom-sheet__body' }, body,
        footer.length ? h('div', { className: 'pana-bottom-sheet__footer' }, [...footer].reverse()) : null)));
  } else {
    el = h('dialog', { className: 'pana-dialog', 'aria-labelledby': titleId, 'data-purpose': form ? 'form' : null,
      style: { '--pana-dialog-width': `${width}px` } },
    h('div', { className: 'pana-dialog__header' },
      h('div', { className: 'pana-dialog__titles' },
        h('h2', { className: 'pana-dialog__title', id: titleId, tabindex: '-1' }, title)),
      h('div', { className: 'pana-dialog__actions' },
        h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button',
          'aria-label': closeLabel, 'data-dialog-close': true }, icon('cancel-01', 'pana-icon')))),
    h('div', { className: 'pana-dialog__content' }, body),
    footer.length ? h('div', { className: 'pana-dialog__footer' }, footer) : null);
  }
  const done = () => {
    if (closed) return;
    closed = true;
    releaseNotices(el);
    el.remove();
    onClose?.();
  };
  el.addEventListener('close', () => setTimeout(done, 0));
  document.body.append(el);
  if (narrow) window.PanaSheet.open(el);
  else window.PanaDialog.open(el);
  return {
    el,
    close() {
      if (closed) return;
      releaseNotices(el);
      if (narrow) window.PanaSheet.close(el);
      else window.PanaDialog.close(el);
      setTimeout(done, 400); // after the leave animation, if no close event came
    },
  };
}

// A text field from the design system. Returns {field, input}.
export function textField({ label, value = '', type = 'text', maxLength, autofocus = false, autocomplete = 'off' }) {
  const id = newId('field');
  const input = h('input', { className: 'pana-text-input__input', id, type, value, maxlength: maxLength,
    autocomplete, autofocus, spellcheck: type === 'email' ? 'false' : null });
  input.value = value;
  const field = h('div', { className: 'pana-field' },
    h('div', { className: 'pana-field__labels' }, h('label', { className: 'pana-field__label', for: id }, label)),
    h('div', { className: 'pana-text-input' }, input));
  return { field, input };
}

// Ask for one name (new board, rename). `onSubmit(name)` may throw an ApiError:
// the panel stays open and `onError(err)` shows it.
// `extra`: an element under the name field (New board's Group Selector).
export function askName({ t, title, label, value = '', submitLabel, maxLength, helper, extra = null, onSubmit, onError }) {
  const { field, input } = textField({ label, value, maxLength, autofocus: true });
  const submit = h('button', { type: 'submit', className: 'pana-button pana-button--primary' }, submitLabel);
  const cancel = h('button', { type: 'button', className: 'pana-button pana-button--secondary' }, t('common.cancel'));
  const form = h('form', { className: 'panel-form', novalidate: true }, field, extra,
    helper ? h('p', { className: 'panel-text' }, helper) : null);
  const panel = openPanel({ title, body: form, footer: [cancel, submit], t });
  submit.setAttribute('form', form.id = newId('form'));
  cancel.addEventListener('click', () => panel.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    submit.setAttribute('aria-busy', 'true');
    try {
      await onSubmit(name);
      panel.close();
    } catch (err) {
      onError?.(err);
    } finally {
      submit.removeAttribute('aria-busy');
    }
  });
  setTimeout(() => { input.focus(); input.select(); }, 50);
  return panel;
}
