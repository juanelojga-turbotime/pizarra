// AlertDialog from the design system: one question before an action that is
// hard to undo (delete a board from the list). Answers a Promise<boolean>.
// Never inside People: there the question is a step of the same Dialog
// (ui/steps.js, issue #184), so no Dialog opens on top of another.
import { h, newId } from './dom.js';
import { releaseNotices } from './notices.js';

// `text` may be a string or an element (the vote's "End for all" names people);
// `cancelLabel` replaces "Cancel" ("Keep voting").
export function confirmAction({ t, title, text, confirmLabel, destructive = false, cancelLabel = null }) {
  const titleId = newId('alert-title');
  const textId = newId('alert-text');
  const cancel = h('button', { className: 'pana-button pana-button--secondary', value: 'cancel' },
    cancelLabel || t('common.cancel'));
  const ok = h('button', { className: `pana-button ${destructive ? 'pana-button--destructive' : 'pana-button--primary'}`,
    value: 'confirm' }, confirmLabel);
  const dialog = h('dialog', { className: 'pana-dialog pana-dialog--alert', role: 'alertdialog',
    'aria-labelledby': titleId, 'aria-describedby': textId, style: { '--pana-dialog-width': '400px' } },
  h('form', { method: 'dialog', className: 'pana-dialog__form' },
    h('div', { className: 'pana-dialog__header' },
      h('div', { className: 'pana-dialog__titles' }, h('h2', { className: 'pana-dialog__title', id: titleId }, title))),
    h('div', { className: 'pana-dialog__content' }, h('span', { id: textId }, text)),
    h('div', { className: 'pana-dialog__footer' }, cancel, ok)));
  document.body.append(dialog);
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'confirm');
      releaseNotices(dialog);
      dialog.remove();
    });
    dialog.returnValue = '';
    dialog.showModal();
    // Pana's cross-origin frame ignores autofocus, so focus Cancel by hand (issue #39).
    setTimeout(() => cancel.focus(), 50);
  });
}
