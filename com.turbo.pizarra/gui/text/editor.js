// The text editor (whiteboard-frontend.md, section 11): one contenteditable div in
// the canvas's DOM layer, placed over the element's text frame and scaled with
// the camera, with the canvas's font, size, line height and indents, so what you
// type sits where the canvas draws it. The canvas skips that element's text
// meanwhile.
//
// Typing goes through the browser and is read back into the text object after
// each input; Enter, Backspace at the start of a list line, Tab, Ctrl/Cmd+B and
// paste go through text/model.js. The formatting bar sits above the editor:
// bold, bullet list, numbered list, indent, outdent and link, and in a text box
// the text size after a divider (spec #178, part C: ui/choice.js). It is the
// only place to change a text box's size (10 Dec 2026).
//
// While the text changes, it is sent about once a second, and once more when
// the editor closes.
import { TEXT_SEND_MS } from '../limits.js';
import { h } from '../ui/dom.js';
import { icon } from '../icons.js';
import { makeChoice } from '../ui/choice.js';
import { renderText, readText, getCaret, setCaret, pastedText } from './dom.js';
import {
  normalize, sameText, toggleBold, isBold, splitLine, insertText, toggleList, indent, linesIn,
  listOf, lineAt, lineStarts, linkAt, setLink, removeLink, toHref, validHref, replaceRange,
} from './model.js';

// frameFor(el, textH) -> the text frame (draw/frame.js) for the element, with
// the height its text of textH board units needs. inkFor(el) -> the text colour.
// boxFor(el, text) -> the box the element is drawn in with this text; the bar
// sits above it. onInput() is called after every change, so the canvas redraws.
// onTab(back), for a table cell: Tab and Shift plus Tab close the editor and
// call it, so the next cell opens; list lines are indented with the bar there.
// onSize(size), for a text box only: the bar shows the text size, and a press
// sends what was typed first, then calls it (the whole box, one undo step).
export function openEditor({
  view, el, t, label, frameFor, inkFor, boxFor, onInput, onText, onClose, onQuickAdd, onTab, onEscape, onSize = null, sizeKind = 'size', sizeOf = (e) => e.size, tools = null, tabIndents = true,
  setTimer = setTimeout, clearTimer = clearTimeout,
}) {
  const div = h('div', {
    className: 'board-editor', contenteditable: 'true', role: 'textbox',
    'aria-multiline': 'true', 'aria-label': label, spellcheck: 'true',
  });
  let current = el;
  let text = normalize(el.text);
  let last = text;
  let timer = null;
  let closed = false;
  let composing = false;
  renderText(div, text);
  div.classList.toggle('board-editor--center', frameFor(el, 0).align === 'center');
  view.domLayer.append(div);

  // ---- the formatting bar ----
  const tool = (name, iconName, run, extra = {}) => {
    const b = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button pana-button--sm',
      'aria-label': t(name), ...extra }, icon(iconName, 'pana-icon pana-icon--sm'));
    b.addEventListener('pointerdown', (e) => e.preventDefault()); // the editor keeps focus and selection
    b.addEventListener('click', () => run());
    window.PanaTooltip?.attach(b, t(name));
    return b;
  };
  const boldBtn = tool('format.bold', 'bold', () => command('bold'), { 'aria-pressed': 'false', 'aria-keyshortcuts': 'Control+B' });
  const linkBtn = tool('format.link', 'link-01', () => openLink(), { 'aria-expanded': 'false' });
  const buttons = h('div', { className: 'board-format__tools' },
    boldBtn,
    tool('format.bullets', 'left-to-right-list-bullet', () => command('bullet')),
    tool('format.numbers', 'left-to-right-list-number', () => command('number')),
    tool('format.outdent', 'text-indent-less', () => command('outdent')),
    tool('format.indent', 'text-indent-more', () => command('indent')),
    linkBtn);
  // Text size, for the whole text box: the only size control (ui/choice.js).
  const sizeChoice = onSize ? makeChoice({ t, kind: sizeKind, current: sizeOf(el), keepFocus: true,
    // Afterwards the control shows the box's size: unchanged if the change was
    // not made (a locked box), and update() sets it when the change lands.
    pick: (size) => { flush(); onSize(size); sizeChoice.set(sizeOf(current)); } }) : null;
  if (sizeChoice) buttons.append(h('hr', { className: 'pana-hr--vertical', 'aria-orientation': 'vertical' }), sizeChoice.el);
  // tools(el) -> more controls after the size (a table cell's fill and text
  // colour), drawn again when the element changes.
  const toolsBox = tools ? h('span', { className: 'board-format__extra', style: 'display:contents' }) : null;
  const drawTools = (e) => { if (toolsBox) toolsBox.replaceChildren(...tools(e)); };
  if (toolsBox) { buttons.append(h('hr', { className: 'pana-hr--vertical', 'aria-orientation': 'vertical' }), toolsBox); drawTools(el); }
  const linkInput = h('input', { type: 'text', inputmode: 'url', className: 'pana-text-input__input', 'aria-label': t('format.linkAddress'),
    placeholder: 'https://', autocomplete: 'off', spellcheck: 'false' });
  const linkError = h('div', { className: 'board-format__error', role: 'alert' });
  const linkRow = h('form', { className: 'board-format__link', hidden: true, novalidate: true },
    h('div', { className: 'pana-text-input pana-text-input--sm board-format__field' }, linkInput),
    h('button', { type: 'submit', className: 'pana-button pana-button--primary pana-button--sm' }, t('format.linkApply')),
    h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-button--sm board-format__remove',
      onClick: () => applyLink(null) }, t('format.linkRemove')),
    linkError);
  const bar = h('div', { className: 'board-format', role: 'toolbar', 'aria-label': t('format.label') }, buttons, linkRow);
  view.domLayer.append(bar);
  let linkRange = null;

  // ---- reading, writing and the caret ----
  function caret() {
    return getCaret(div) || { start: text.s.length, end: text.s.length };
  }

  // The editor's own undo history. Every input re-draws the editor's DOM, which
  // clears the browser's undo, so Ctrl/Cmd+Z and redo are handled here: one
  // step per command or paste, and one step for typing that comes in a burst.
  const UNDO_MAX = 200;
  const TYPE_BURST_MS = 1000;
  const steps = [{ text, start: text.s.length, end: text.s.length, kind: 'open', time: 0 }];
  let pos = 0; // the step on screen

  function record(start, end, kind) {
    const top = steps[pos];
    if (sameText(top.text, text)) { top.start = start; top.end = end; return; }
    steps.length = pos + 1; // a new change drops what could be redone
    const now = Date.now();
    if (kind === 'type' && top.kind === 'type' && now - top.time < TYPE_BURST_MS) {
      Object.assign(top, { text, start, end, time: now });
      return;
    }
    steps.push({ text, start, end, kind, time: now });
    if (steps.length > UNDO_MAX) steps.shift();
    pos = steps.length - 1;
  }

  function travel(by) {
    const i = pos + by;
    if (i < 0 || i >= steps.length) return;
    pos = i;
    const st = steps[i];
    st.kind = 'jump'; // typing after an undo starts a new step
    show(st.text, st.start, st.end, null);
  }

  function show(next, start, end = start, kind = 'edit') {
    text = normalize(next);
    renderText(div, text);
    setCaret(div, text.s, start, end);
    if (kind) record(start, end, kind);
    changed();
  }

  function changed() {
    place();
    syncBar();
    onInput?.();
    if (!sameText(text, last) && timer === null) timer = setTimer(flush, TEXT_SEND_MS);
  }

  function flush() {
    if (timer !== null) { clearTimer(timer); timer = null; }
    if (!sameText(text, last)) { last = text; onText(text); }
  }

  function command(name, c = caret()) {
    const { start, end } = c;
    if (name === 'bold') { show(toggleBold(text, start, end), start, end); return; }
    const lines = linesIn(text, start, end);
    if (name === 'bullet' || name === 'number') show(toggleList(text, lines, name), start, end);
    else if (name === 'indent') show(indent(text, lines, 1), start, end);
    else if (name === 'outdent') show(indent(text, lines, -1), start, end);
  }

  // ---- placing ----
  function place(cam = view.camera) {
    const textH = div.offsetHeight || 0;
    const frame = frameFor(current, textH);
    const z = cam.zoom;
    const top = frame.valign === 'middle' ? frame.y + Math.max(0, (frame.h - textH) / 2) : frame.y;
    div.style.width = Number.isFinite(frame.w) ? `${frame.w}px` : 'max-content';
    div.style.minWidth = Number.isFinite(frame.w) ? '' : `${Math.ceil(frame.size / 2)}px`;
    div.style.minHeight = `${frame.lineH}px`;
    div.style.font = frame.fonts.regular;
    div.style.lineHeight = `${frame.lineH}px`;
    div.style.color = inkFor(current);
    div.style.transform = `translate(${(frame.x - cam.x) * z}px, ${(top - cam.y) * z}px) scale(${z})`;
    // The bar sits above the element, or below when there is no room.
    const box = boxFor ? boxFor(current, text) : { x: frame.x, y: top, w: Number.isFinite(frame.w) ? frame.w : div.offsetWidth, h: textH };
    const bx = (box.x - cam.x) * z;
    const by = (box.y - cam.y) * z;
    const layerW = view.domLayer.clientWidth || view.width || 0;
    const bw = bar.offsetWidth;
    const bh = bar.offsetHeight;
    const left = Math.max(8, Math.min(layerW - bw - 8, bx + (box.w * z) / 2 - bw / 2));
    let y = by - bh - 12;
    if (y < 56) y = by + box.h * z + 12;
    bar.style.transform = `translate(${Math.round(left)}px, ${Math.round(y)}px)`;
  }

  function syncBar() {
    const { start, end } = caret();
    boldBtn.setAttribute('aria-pressed', String(start < end && isBold(text, start, end)));
  }

  // ---- links ----
  function openLink() {
    if (!linkRow.hidden) { closeLink(true); return; }
    const c = caret();
    const at = c.start === c.end ? linkAt(text, Math.max(0, c.start - (c.start > 0 && !linkAt(text, c.start) ? 1 : 0))) : null;
    linkRange = at ? { start: at.link[0], end: at.link[1] } : c;
    linkInput.value = at ? at.href : (linkAt(text, c.start)?.href || '');
    linkRow.querySelector('.board-format__remove').hidden = !at && !linkAt(text, c.start);
    linkError.textContent = '';
    linkRow.hidden = false;
    linkBtn.setAttribute('aria-expanded', 'true');
    place();
    linkInput.focus();
  }

  function closeLink(refocus) {
    linkRow.hidden = true;
    linkBtn.setAttribute('aria-expanded', 'false');
    place();
    if (refocus && !closed) {
      div.focus({ preventScroll: true });
      if (linkRange) setCaret(div, text.s, linkRange.start, linkRange.end);
    }
  }

  function applyLink(href) {
    const { start, end } = linkRange || caret();
    if (href === null) {
      const next = removeLink(text, start, Math.max(end, start + 1));
      closeLink(true);
      show(next, start, end);
      return;
    }
    const addr = toHref(href);
    if (!addr) { linkError.textContent = t('format.linkBad'); linkInput.focus(); return; }
    let next = text;
    let a = start;
    let b = end;
    if (a === b) {
      // Nothing selected: the address itself goes in, as a link.
      next = replaceRange(text, a, a, addr);
      b = a + addr.length;
    }
    next = setLink(next, a, b, addr);
    closeLink(true);
    show(next, b);
  }

  linkRow.addEventListener('submit', (e) => { e.preventDefault(); applyLink(linkInput.value); });
  linkInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); closeLink(true); }
  });
  linkRow.addEventListener('keyup', (e) => e.stopPropagation());

  // ---- events ----
  function input() {
    if (composing) return;
    const c = caret();
    const next = readText(div);
    show(next, Math.min(c.start, next.s.length), Math.min(c.end, next.s.length), 'type');
  }

  function keydown(e) {
    e.stopPropagation(); // board shortcuts (Space, Delete, letters) must not fire
    if (composing || e.isComposing) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (e.key === 'Escape') { e.preventDefault(); close(); onEscape?.(); return; }
    if (e.key === 'Enter' && mod) {
      if (onQuickAdd) { e.preventDefault(); close(); onQuickAdd(); }
      return;
    }
    if (mod && !e.altKey && k === 'z') { e.preventDefault(); travel(e.shiftKey ? 1 : -1); return; }
    if (mod && !e.altKey && k === 'y') { e.preventDefault(); travel(1); return; }
    if (mod && !e.altKey && k === 'b') { e.preventDefault(); command('bold'); return; }
    if (mod && !e.altKey && (k === 'i' || k === 'u')) { e.preventDefault(); return; } // no italic or underline in the MVP
    if (mod && !e.altKey && k === 'k') return; // the SDK's
    const c = caret();
    if (e.key === 'Enter') {
      e.preventDefault();
      const r = splitLine(text, c.start, c.end);
      show(r.text, r.caret);
      return;
    }
    if (e.key === 'Tab' && onTab && !mod && !e.altKey) {
      e.preventDefault();
      close();
      onTab(e.shiftKey);
      return;
    }
    // Tab indents list lines only; on plain lines it moves focus as usual.
    if (e.key === 'Tab' && tabIndents && linesIn(text, c.start, c.end).some((l) => listOf(text, l))) {
      e.preventDefault();
      command(e.shiftKey ? 'outdent' : 'indent', c);
      return;
    }
    if (e.key === 'Backspace' && c.start === c.end) {
      const line = lineAt(text.s, c.start);
      const mark = listOf(text, line);
      if (mark && lineStarts(text.s)[line] === c.start) {
        e.preventDefault();
        show(toggleList(text, [line], mark.list), c.start);
      }
    }
  }

  function paste(e) {
    e.preventDefault();
    const c = caret();
    const frag = pastedText(e);
    const addr = frag.s.trim();
    if (c.start < c.end && !addr.includes('\n') && validHref(addr)) {
      show(setLink(text, c.start, c.end, addr), c.end);
      return;
    }
    const r = insertText(text, c.start, c.end, frag);
    show(r.text, r.caret);
  }

  // A colour menu opened from the bar lives in <body>; focus there keeps it open.
  const inMenu = (n) => !!(n && n.closest && n.closest('[role="menu"], [popover]'));

  function blur(e) {
    // Focus moving into the formatting bar keeps the editor open.
    if (bar.contains(e.relatedTarget) || inMenu(e.relatedTarget)) return;
    if (!closed) close();
  }

  function selectionchange() {
    if (document.activeElement === div) syncBar();
  }

  div.addEventListener('input', input);
  // Undo and redo from the browser's own menu go through the history too.
  div.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
      e.preventDefault();
      travel(e.inputType === 'historyUndo' ? -1 : 1);
    }
  });
  div.addEventListener('keydown', keydown);
  div.addEventListener('keyup', (e) => e.stopPropagation());
  div.addEventListener('paste', paste);
  div.addEventListener('compositionstart', () => { composing = true; });
  div.addEventListener('compositionend', () => { composing = false; input(); });
  div.addEventListener('pointerdown', (e) => e.stopPropagation());
  // A click on a link while editing does not leave the board.
  div.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('a')) e.preventDefault(); });
  div.addEventListener('blur', blur);
  bar.addEventListener('pointerdown', (e) => e.stopPropagation());
  bar.addEventListener('focusout', (e) => {
    if (closed || div.contains(e.relatedTarget) || bar.contains(e.relatedTarget) || inMenu(e.relatedTarget)) return;
    close();
  });
  document.addEventListener('selectionchange', selectionchange);
  const offCamera = view.onCamera((cam) => place(cam));
  place();
  div.focus({ preventScroll: true });
  setCaret(div, text.s, text.s.length);
  syncBar();

  function close(save = true) {
    if (closed) return;
    closed = true;
    if (save) flush();
    else if (timer !== null) clearTimer(timer);
    offCamera();
    document.removeEventListener('selectionchange', selectionchange);
    div.remove();
    bar.remove();
    onClose(save, text);
  }

  return {
    id: el.id,
    // The element changed under the editor (moved, recoloured, resized).
    update(next) {
      const was = current; current = next; sizeChoice?.set(sizeOf(next));
      if (toolsBox && JSON.stringify(was?.cell_styles) !== JSON.stringify(next?.cell_styles)) {
        // A colour picked from a palette: the bar is drawn again (the palette
        // that held focus goes with it), so focus comes back to the text.
        const a = document.activeElement;
        const away = !a || a === document.body || toolsBox.contains(a) || inMenu(a);
        drawTools(next);
        if (away && !closed) div.focus({ preventScroll: true });
      }
      place();
    },
    // Replaces the whole text with `s`, as typing it would (one edit group):
    // a character typed on a selected cell starts editing with it.
    typeOver(s) { const r = insertText(text, 0, text.s.length, { s, marks: [] }); show(r.text, r.caret, r.caret, 'type'); },
    text: () => text,
    height: () => div.offsetHeight || 0,
    close,
  };
}
