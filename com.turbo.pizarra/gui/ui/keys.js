// Where the board's keys may come from (whiteboard-frontend.md, section 10, "Keys"; issue
// #36). The board listens on the document, not only on its area: a clicked
// button keeps the focus, and a closed tip or Popover leaves it on <body>, and
// the keys must still reach the board then. No DOM here beyond what the event
// carries: tests import it.

// Keys a focused button keeps: they press it or move the focus on.
const BUTTON_KEYS = new Set(['Enter', ' ', 'Tab']);

// What keeps its own keys, even inside the board: the dialogs, menus, Popovers
// and lists of the design system, and the hidden list (its items take Enter and
// Delete). A tip is a Popover too, but its buttons are only "Got it" and "Next".
const KEEPS_KEYS = 'dialog, [role="dialog"]:not(.board-tip), [role="menu"], [role="listbox"], [popover]:not(.board-tip), .mirror';

// boardKeySource(e, {area, root, dialogOpen}) answers where a keydown comes from,
// for the board: 'area' (the board area has the focus), 'page' (nothing has
// it), 'button' (a button of the board's own chrome: the toolbar, zoom, undo,
// the options bar, the top bar, a tip), or null when the key is not the board's.
// Text fields, editors, dialogs and menus never give their keys to the board;
// neither does a key already used (a group's arrow keys, a tip's Escape).
// dialogOpen is true while a dialog or a menu or picker Popover is open (the
// table picker, say): then only the board area gives its keys to the board.
// pageText is true while text outside the board area is selected: then Ctrl or
// Cmd plus C (and X) copies that text, and only the board area gives them.
export function boardKeySource(e, { area, root, dialogOpen = false, pageText = false }) {
  const tg = e.target;
  if (tg === area) return 'area';
  if (e.defaultPrevented || e.isComposing || dialogOpen) return null;
  if (pageText && (e.ctrlKey || e.metaKey) && /^[cx]$/i.test(e.key)) return null;
  if (!tg || !tg.tagName) return null;
  if (tg.tagName === 'BODY' || tg.tagName === 'HTML') return 'page';
  if (tg.tagName !== 'BUTTON' || BUTTON_KEYS.has(e.key)) return null;
  if (tg.closest(KEEPS_KEYS)) return null;
  return root.contains(tg) || tg.closest('.board-tip') ? 'button' : null;
}
