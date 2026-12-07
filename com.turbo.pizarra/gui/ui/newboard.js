// New board (pizarra-frontend.md, section 15). Step 2: a blank board only; the
// template picker comes in step 8. Host only.
import { askName } from './panel.js';
import { toastError } from './notices.js';
import { MAX_NAME } from '../limits.js';

export function openNewBoard({ t, api, onCreated }) {
  return askName({
    t,
    title: t('newboard.title'),
    label: t('newboard.name'),
    value: t('newboard.defaultName'),
    submitLabel: t('newboard.create'),
    maxLength: MAX_NAME,
    async onSubmit(name) {
      const reply = await api.createBoard(name);
      onCreated(reply.board);
    },
    onError: (err) => toastError(t, err),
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
