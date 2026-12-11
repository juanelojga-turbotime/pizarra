// The board menu (whiteboard-frontend.md, section 15): a Dropdown on the board's
// name, at the top left of the board. "All boards" for everyone, the way back
// to the board list inside the trick (issue #45); rename for the owner and the
// admin; export for everyone who can edit; members for everyone. Duplicate and delete
// live on the board list card, not here.
//
// PNG export comes in step 12 (ui/export.js). Until then its item is shown
// disabled with "coming soon", so the menu already has its final shape.
import { h } from './dom.js';
import { icon } from '../icons.js';

// The items for a role. No DOM: tests import it. readOnly: a voting round runs
// (#169), so rename is greyed out; Members opens read-only.
export function boardMenuItems(t, role, { exportReady = false, readOnly = false } = {}) {
  const items = [{ label: t('menu.allBoards'), value: 'list' }, { type: 'divider' }];
  if (role === 'owner' || role === 'admin' || role === 'host') {
    items.push(readOnly ? { label: t('board.rename'), value: 'rename', disabled: true } : { label: t('board.rename'), value: 'rename' });
  }
  if (role && role !== 'viewer') {
    items.push(exportReady ? { label: t('menu.export'), value: 'export' }
      : { label: t('menu.exportSoon'), value: 'export', disabled: true });
  }
  items.push({ label: t('board.members'), value: 'members' });
  return items;
}

let lastMenu = null;

// makeBoardMenu({t, name, role, onList, onRename, onExport, onMembers, readOnly}) -> the trigger button.
export function makeBoardMenu({ t, name, role, onList, onRename, onExport, onMembers, readOnly = false }) {
  const trigger = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-button--sm board-menu',
    'aria-label': t('menu.boardMenu', { name }) },
  h('span', { className: 'board-name' }, name), icon('arrow-down-01', 'pana-icon pana-icon--sm'));
  const actions = { list: onList, rename: onRename, export: onExport, members: onMembers };
  // The design system adds the popup to <body>; only one board is open at a
  // time, so a new menu drops the one before it (each rename makes a new one).
  lastMenu?.remove();
  const menu = window.PanaMenu?.attach(trigger, boardMenuItems(t, role, { exportReady: !!onExport, readOnly }),
    (value) => { if (!(readOnly && value === 'rename')) actions[value]?.(); });
  lastMenu = menu?.el || null;
  return trigger;
}
