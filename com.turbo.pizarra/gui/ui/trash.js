// Trash (whiteboard-frontend.md, section 15; whiteboard-product.md, section 6.7).
// Dialog or BottomSheet from the board list, for owners and the admin: a List of
// the boards in Trash that the caller owns (all of them, for the admin), each
// with its days left and "Restore". After TRASH_DAYS the host deletes a board
// for good during housekeeping; nothing here deletes for good.
import { h, spinner } from './dom.js';
import { icon } from '../icons.js';
import { openPanel } from './panel.js';
import { toast, toastError } from './notices.js';

// "12 days left", "1 day left", or due for housekeeping. No DOM: tests import it.
export function daysLeftText(t, days) {
  if (days <= 0) return t('trash.due');
  return t(days === 1 ? 'trash.dayLeft' : 'trash.daysLeft', { n: days });
}

// onRestored(board): the board list loads again.
export function openTrash({ t, api, onRestored }) {
  const body = h('div', { className: 'trash' });
  const panel = openPanel({ title: t('trash.title'), body, t, form: false, width: 480 });
  let boards = [];

  async function load() {
    try {
      boards = (await api.listTrash()).boards;
      render();
    } catch (err) {
      toastError(t, err);
      panel.close();
    }
  }

  async function restore(board, button) {
    button.setAttribute('aria-busy', 'true');
    button.disabled = true;
    try {
      const reply = await api.restoreBoard(board.id);
      toast(t('trash.restored', { name: board.name }));
      onRestored?.(reply.board);
    } catch (err) {
      toastError(t, err);
    }
    await load();
  }

  function row(board) {
    // Once its days are over the back end refuses a restore (housekeeping may
    // be deleting it), so no button is offered.
    let button = null;
    if (board.days_left > 0) {
      button = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm',
        'aria-label': t('trash.restoreName', { name: board.name }) }, t('trash.restore'));
      button.addEventListener('click', () => restore(board, button));
    }
    return h('li', { className: 'pana-list__item members-row' },
      h('span', { className: 'pana-list__start', 'aria-hidden': 'true' }, icon('grid-view', 'pana-icon pana-icon--secondary')),
      h('span', { className: 'pana-list__content' },
        h('span', { className: 'pana-list__title' }, board.name),
        h('span', { className: 'pana-list__description' }, daysLeftText(t, board.days_left))),
      h('span', { className: 'pana-list__end members-row__end' }, button));
  }

  function render() {
    body.replaceChildren(
      h('p', { className: 'members-hint members-hint--top' }, t('trash.hint')),
      boards.length
        ? h('ul', { className: 'pana-list pana-list--divided members-list', role: 'list', 'aria-label': t('trash.title') },
          boards.map(row))
        : h('div', { className: 'pana-empty-state' },
          h('div', { className: 'pana-empty-state__icon', 'aria-hidden': 'true' },
            icon('delete-02', 'pana-icon pana-icon--lg pana-icon--secondary')),
          h('div', { className: 'pana-empty-state__text' },
            h('p', { className: 'pana-empty-state__description' }, t('trash.empty')))));
  }

  body.append(h('div', { className: 'members-loading' }, spinner(t('common.loading'))));
  load();
  return panel;
}
