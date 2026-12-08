// The bottom toolbar (pizarra-frontend.md, section 10, "Tools"). Select, Hand and
// Sticky note since step 3; Text and the three shapes since step 4, Arrow since
// step 5, Section since step 6, Table since step 7 (a button only, no key), in
// the mockup's order; each later step adds its tool here. The toolbar shows
// only what the caller's role allows; a viewer gets the hand tool too.
import { h } from './dom.js';
import { icon } from '../icons.js';

export const TOOLS = [
  { id: 'select', key: 'V', icon: 'cursor', label: 'tool.select', role: 'editor' },
  { id: 'hand', key: 'H', icon: 'hand', label: 'tool.hand', role: 'viewer' },
  { id: 'sticky', key: 'S', icon: 'sticky-note', label: 'tool.sticky', role: 'editor' },
  { id: 'text', key: 'T', icon: 'text', label: 'tool.text', role: 'editor' },
  { id: 'rect', key: 'R', icon: 'square', label: 'tool.rect', role: 'editor' },
  { id: 'ellipse', key: 'O', icon: 'circle', label: 'tool.ellipse', role: 'editor' },
  { id: 'diamond', key: 'D', icon: 'diamond', label: 'tool.diamond', role: 'editor' },
  { id: 'arrow', key: 'A', icon: 'arrow-up-right-01', label: 'tool.arrow', role: 'editor' },
  { id: 'section', key: 'F', icon: 'frame', label: 'tool.section', role: 'editor' },
  { id: 'table', key: null, icon: 'table', label: 'tool.table', role: 'editor' },
];

// decorate(toolId, button) lets the board add to a tool's button (the table
// tool's Popover).
export function makeToolbar({ t, role, onTool, decorate = () => {} }) {
  const RANK = { viewer: 1, editor: 2, owner: 3, admin: 4 };
  const allowed = TOOLS.filter((tool) => (RANK[role] || 0) >= RANK[tool.role]);
  const buttons = allowed.map((tool) => {
    const name = t(tool.label);
    const b = h('button', { type: 'button', className: 'pana-button pana-toggle-button pana-icon-button',
      'aria-pressed': 'false', value: tool.id, 'aria-label': name, ...(tool.key ? { 'aria-keyshortcuts': tool.key } : {}) },
    icon(tool.icon, 'pana-icon'));
    window.PanaTooltip?.attach(b, tool.key ? t('tool.withKey', { name, key: tool.key }) : name);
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
    setDisabled(off) {
      if (off) group.setAttribute('aria-disabled', 'true');
      else group.removeAttribute('aria-disabled');
    },
  };
}
