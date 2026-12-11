// A tiny element builder. Text is always set as text, never as HTML, so board
// names and display names can never become markup.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'className') el.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [prop, val] of Object.entries(v)) el.style.setProperty(prop.startsWith('--') ? prop : prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), val);
    }
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

let uid = 0;
export function newId(prefix) {
  uid += 1;
  return `${prefix}-${uid}`;
}

// A spinner, from the design system (sizes and dash arrays from its gallery).
export function spinner(label, size = 'lg') {
  const r = size === 'lg' ? 9 : 7;
  const dash = size === 'lg' ? '21.206 35.343' : '16.493361431346415 27.48893571891069';
  const svgNs = 'http://www.w3.org/2000/svg';
  const ring = (cls, extra) => {
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('class', cls);
    svg.setAttribute('aria-hidden', 'true');
    const c = document.createElementNS(svgNs, 'circle');
    c.setAttribute('cx', '50%'); c.setAttribute('cy', '50%'); c.setAttribute('r', String(r));
    if (extra) c.setAttribute('stroke-dasharray', extra);
    svg.append(c);
    return svg;
  };
  return h('span', { className: `pana-spinner pana-spinner--${size}`, role: 'progressbar', 'aria-label': label },
    ring('pana-spinner__track'), ring('pana-spinner__arc', dash));
}

// Tooltips and menus from the design system add their popups to <body>. A part
// that re-renders keeps them in a bag and drops them before the next render.
const openPanels = new Set();
function closePanels(except) {
  for (const o of openPanels) {
    if (!o.isConnected) { openPanels.delete(o); continue; }
    if (o !== except && o.matches(':popover-open')) o.hidePopover();
  }
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('pointerdown', (e) => {
    const inside = [...openPanels].find((o) => o.contains(e.target));
    if (inside) return;
    // A press on a palette's own trigger is handled by its click (toggle).
    if (e.target.closest?.('[aria-haspopup="true"][aria-expanded="true"]')) return;
    closePanels(null);
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanels(null); }, true);
}

export function popupBag() {
  let items = [];
  return {
    tip(el, text) { const api = window.PanaTooltip?.attach(el, text); if (api) items.push(api.el); return api; },
    menu(el, entries, onSelect) {
      const api = window.PanaMenu?.attach(el, entries, onSelect);
      if (api && api.el) { items.push(api.el); holdTipWhileMenuHides(el, api.el); }
      return api;
    },
    // A popover of custom content under a trigger (the table colour palettes).
    panel(el, layer) {
      document.body.append(layer); items.push(layer);
      el.setAttribute('aria-haspopup', 'true');
      layer.addEventListener('toggle', (e) => el.setAttribute('aria-expanded', String(e.newState === 'open')));
      // Manual popover: we enforce one open at a time and close it ourselves on
      // an outside press or Escape (two palettes overlapped, Juan 11 Dec 2026).
      layer.popover = 'manual';
      el.addEventListener('click', () => {
        if (layer.matches(':popover-open')) { layer.hidePopover(); return; }
        closePanels(layer);
        openPanels.add(layer);
        layer.showPopover();
        const r = el.getBoundingClientRect();
        const w = layer.offsetWidth;
        layer.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left))}px`;
        layer.style.top = `${r.bottom + 6}px`;
        layer.querySelector('[aria-pressed="true"]')?.focus();
      });
      return layer;
    },
    clear() { for (const el of items) el.remove(); items = []; },
  };
}

// A menu trigger with a Tooltip (issue #38). When the menu closes from the keys
// (Escape, Tab, Enter), the browser gives the focus back to the trigger while it
// is still hiding the menu. The Tooltip's focusin then calls showPopover(), and
// the browser throws "Invalid to show a popover during another show operation".
// While the menu hides, the Tooltip waits; it shows once the hide is over, on
// the same terms the design system uses (the focus is on the trigger and shows).
export function holdTipWhileMenuHides(trigger, layer) {
  let hiding = false;
  layer.addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'closed') return;
    hiding = true;
    setTimeout(() => { hiding = false; });
  });
  // Capture on the trigger runs before the Tooltip's own focusin.
  trigger.addEventListener('focusin', (e) => {
    if (!hiding) return;
    e.stopImmediatePropagation();
    setTimeout(() => {
      let visible = false;
      try { visible = trigger.matches(':focus-visible'); } catch { /* old browsers */ }
      if (visible && document.activeElement === trigger) trigger._panaTooltip?.show();
    });
  }, true);
}
