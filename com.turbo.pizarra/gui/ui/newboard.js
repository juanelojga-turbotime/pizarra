// New board (whiteboard-frontend.md, section 15). A name only: templates left the
// MVP, and the dialog points to Pana for a ready layout. Managers and the admin.
import { askName } from './panel.js';
import { toastError } from './notices.js';
import { MAX_NAME } from '../limits.js';

// `onNotManager`: Manager was taken away since the list loaded. The list
// reloads behind the panel, so `is_manager` and the New board button
// follow (issue #64).
export function openNewBoard({ t, api, onCreated, onNotManager }) {
  return askName({
    t,
    title: t('newboard.title'),
    label: t('newboard.name'),
    value: t('newboard.defaultName'),
    submitLabel: t('newboard.create'),
    helper: t('newboard.askPana'),
    maxLength: MAX_NAME,
    async onSubmit(name) {
      const reply = await api.createBoard(name);
      onCreated(reply.board);
    },
    onError: (err) => {
      toastError(t, err);
      if (err && err.code === 'not_manager') onNotManager?.();
    },
  });
}

export function openRename({ t, api, board, onRenamed }) {
  return askName({
    t,
    title: t('rename.title'),
    label: t('newboard.name'),
    value: board.name,
    submitLabel: t('rename.save'),
    maxLength: MAX_NAME,
    async onSubmit(name) {
      const reply = await api.renameBoard(board.id, name);
      onRenamed(reply.board);
    },
    onError: (err) => toastError(t, err),
  });
}
