// The shortcuts panel (whiteboard-frontend.md, section 10, "Keys"; product 6.13;
// mockup Workshop.dc.html). One table lists every shortcut with its keys, what
// it does and the role it needs. The toolbar takes its tool letters from here,
// and a test checks that every key the board binds is in the table, so the
// panel and the keys never disagree. Opened by "?" (the key, or the button
// after Fit); a Dialog, or a BottomSheet on a narrow board. Never on a phone.
import { h } from './dom.js';
import { openPanel } from './panel.js';

const RANK = { viewer: 1, editor: 2, owner: 3, admin: 4, host: 4 };

// keys: what the panel shows, with "Mod" for Ctrl (Cmd on a Mac) and "Alt" for
// Alt (Option on a Mac). A row with
// `tool` is a tool's letter. `button`: it has no key, only its button.
export const SHORTCUTS = [
  { id: 'select', tool: 'select', keys: ['V'], label: 'tool.select', role: 'editor' },
  { id: 'hand', tool: 'hand', keys: ['H'], label: 'tool.hand', role: 'viewer', extra: 'help.orSpace' },
  { id: 'sticky', tool: 'sticky', keys: ['S'], label: 'tool.sticky', role: 'editor' },
  { id: 'text', tool: 'text', keys: ['T'], label: 'tool.text', role: 'editor' },
  { id: 'rect', tool: 'rect', keys: ['R'], label: 'tool.rect', role: 'editor' },
  { id: 'ellipse', tool: 'ellipse', keys: ['O'], label: 'tool.ellipse', role: 'editor' },
  { id: 'diamond', tool: 'diamond', keys: ['D'], label: 'tool.diamond', role: 'editor' },
  { id: 'arrow', tool: 'arrow', keys: ['A'], label: 'tool.arrow', role: 'editor' },
  { id: 'section', tool: 'section', keys: ['F'], label: 'tool.section', role: 'editor' },
  { id: 'table', tool: 'table', keys: null, label: 'tool.table', role: 'editor', button: true },
  { id: 'vote', keys: null, label: 'vote.button', role: 'editor', button: true },
  { id: 'escape', keys: ['Esc'], label: 'help.escape', role: 'editor' },
  { id: 'fit', keys: ['Shift', '1'], label: 'zoom.fit', role: 'viewer' },
  { id: 'undo', keys: ['Mod', 'Z'], label: 'undo.undo', role: 'editor' },
  { id: 'redo', keys: ['Mod', 'Shift', 'Z'], label: 'undo.redo', role: 'editor' },
  { id: 'copy', keys: ['Mod', 'C'], label: 'help.copy', role: 'editor' },
  { id: 'paste', keys: ['Mod', 'V'], label: 'help.paste', role: 'editor' },
  { id: 'duplicate', keys: ['Mod', 'D'], label: 'help.duplicate', role: 'editor' },
  { id: 'lock', keys: ['Mod', 'Shift', 'L'], label: 'help.lock', role: 'editor' },
  { id: 'all', keys: ['Mod', 'A'], label: 'help.selectAll', role: 'editor' },
  { id: 'nudge', keys: ['←↑↓→'], label: 'help.nudge', role: 'editor' },
  { id: 'delete', keys: ['Delete'], label: 'help.delete', role: 'editor' },
  { id: 'edit', keys: ['Enter'], label: 'help.edit', role: 'editor' },
  { id: 'right', keys: ['Mod', 'Enter'], label: 'help.stickyRight', role: 'editor' },
  // Issue #178: Alt (Option on a Mac) held while dragging a handle of a shape or section.
  { id: 'resizeCentre', keys: ['Alt'], label: 'help.resizeCentre', role: 'editor' },
  // PR #208: Ctrl (Cmd on a Mac) held while moving or resizing: no snapping.
  { id: 'snapOff', keys: ['Mod'], label: 'help.snapOff', role: 'editor' },
  { id: 'help', keys: ['?'], label: 'help.thisPanel', role: 'viewer' },
];

// The tool a letter key picks, for a role; null when none.
export function toolForKey(key, role) {
  const k = String(key || '').toUpperCase();
  const row = SHORTCUTS.find((s) => s.tool && s.keys && s.keys.length === 1 && s.keys[0] === k);
  return row && (RANK[role] || 0) >= RANK[row.role] ? row.tool : null;
}

// A tool's key, as the toolbar shows it, or null.
export function keyOfTool(tool) {
  const row = SHORTCUTS.find((s) => s.tool === tool);
  return row && row.keys ? row.keys[0] : null;
}

// The rows a role can use, each with its keys as words: "Ctrl" or "Cmd", "Alt" or "Option".
// No DOM: tests import it.
export function shortcutsFor(t, role, isMac = false) {
  const mod = isMac ? 'Cmd' : 'Ctrl';
  return SHORTCUTS.filter((s) => (RANK[role] || 0) >= RANK[s.role]).map((s) => ({
    id: s.id,
    label: t(s.label),
    keys: s.keys ? s.keys.map((k) => (k === 'Mod' ? mod : k === 'Alt' && isMac ? 'Option' : k)) : null,
    extra: s.extra ? t(s.extra) : null,
    button: !!s.button,
  }));
}

export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

export function openHelp({ t, role }) {
  const rows = shortcutsFor(t, role, isMac());
  const keyCaps = (r) => {
    if (r.button) return [h('span', { className: 'help-note' }, t('help.button'))];
    const caps = [];
    r.keys.forEach((k, i) => { if (i) caps.push(' '); caps.push(h('kbd', {}, k)); });
    if (r.extra) caps.push(' ', h('span', { className: 'help-note' }, r.extra));
    return caps;
  };
  const list = h('ul', { className: 'help-list' },
    rows.map((r) => h('li', { className: 'help-row', 'data-id': r.id },
      h('span', {}, r.label), h('span', { className: 'help-keys' }, keyCaps(r)))));
  const body = h('div', { className: 'help-body' }, h('p', { className: 'panel-text' }, t('help.subtitle')), list);
  return openPanel({ title: t('help.title'), body, t, form: false, width: 400 });
}
