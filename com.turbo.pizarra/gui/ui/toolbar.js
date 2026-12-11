// The bottom toolbar (whiteboard-frontend.md, section 10, "Tools"). Select, Hand and
// Sticky note since step 3; Text and the three shapes since step 4, Arrow since
// step 5, Section since step 6, Table since step 7 (a button only, no key), in
// the mockup's order; each later step adds its tool here. The toolbar shows
// only what the caller's role allows; a viewer gets the hand tool too. Small
// ghost toggle buttons; only the active tool has the accent fill (spec #178, part C).
import { h } from './dom.js';
import { icon } from '../icons.js';
import { keyOfTool } from './help.js';

// The letter keys come from the shortcut table (ui/help.js, step 12).
const TOOL_LIST = [
  { id: 'select', icon: 'cursor', label: 'tool.select', role: 'editor' },
  { id: 'hand', icon: 'hand', label: 'tool.hand', role: 'viewer' },
  { id: 'sticky', icon: 'sticky-note', label: 'tool.sticky', role: 'editor' },
  { id: 'text', icon: 'text', label: 'tool.text', role: 'editor' },
  { id: 'rect', icon: 'square', label: 'tool.rect', role: 'editor' },
  { id: 'ellipse', icon: 'circle', label: 'tool.ellipse', role: 'editor' },
  { id: 'diamond', icon: 'diamond', label: 'tool.diamond', role: 'editor' },
  { id: 'arrow', icon: 'arrow-up-right-01', label: 'tool.arrow', role: 'editor' },
  { id: 'section', icon: 'frame', label: 'tool.section', role: 'editor' },
  { id: 'table', icon: 'table', label: 'tool.table', role: 'editor' },
];
export const TOOLS = TOOL_LIST.map((tool) => ({ ...tool, key: keyOfTool(tool.id) }));

// decorate(toolId, button) lets the board add to a tool's button (the table
// tool's Popover).
export function makeToolbar({ t, role, onTool, decorate = () => {} }) {
  const RANK = { viewer: 1, editor: 2, owner: 3, admin: 4, host: 4 };
  const allowed = TOOLS.filter((tool) => (RANK[role] || 0) >= RANK[tool.role]);
  const tips = new Map(); // button -> its Tooltip and its own text
  const buttons = allowed.map((tool) => {
    const name = t(tool.label);
    const b = h('button', { type: 'button', className: 'pana-button pana-toggle-button pana-icon-button pana-button--sm',
      'aria-pressed': 'false', value: tool.id, 'aria-label': name, ...(tool.key ? { 'aria-keyshortcuts': tool.key } : {}) },
    icon(tool.icon, 'pana-icon'));
    const own = tool.key ? t('tool.withKey', { name, key: tool.key }) : name;
    tips.set(b, { api: window.PanaTooltip?.attach(b, own), own });
    decorate(tool.id, b);
    return b;
  });
  const group = h('div', { className: 'pana-button-group pana-toggle-button-group pana-button-group--elevated board-toolbar',
    role: 'group', 'aria-label': t('toolbar.label'), 'data-type': 'single' }, buttons);
  window.PanaToggleButtonGroup?.attach(group);
  let current = null;

  function setTool(id) {
    current = id;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.value === id));
  }
  group.addEventListener('pana-change', (e) => {
    const value = e.detail.value;
    if (!value) { setTool(current); return; } // one tool is always on
    setTool(value);
    onTool(value);
  });
  setTool(allowed[0]?.id || null);
  return {
    el: group,
    tool: () => current,
    setTool,
    keyFor(key) { return allowed.find((tool) => tool.key && tool.key.toLowerCase() === key.toLowerCase())?.id || null; },
    // While a voting round runs (#169): every tool but the hand stays in place,
    // greyed out, with the tooltip `tip` ("Not while a vote is running").
    setReadOnly(on, tip) {
      for (const b of buttons) {
        if (b.value === 'hand') continue;
        if (on) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
        const t2 = tips.get(b);
        t2?.api?.setText(on ? tip : t2.own);
      }
    },
    setDisabled(off) {
      if (off) group.setAttribute('aria-disabled', 'true');
      else group.removeAttribute('aria-disabled');
    },
  };
}
