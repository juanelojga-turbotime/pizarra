// The text editor (pizarra-frontend.md, section 11): one contenteditable div in
// the canvas's DOM layer, placed over the element and scaled with the camera,
// with the canvas's font, size, line height and padding, so what you type sits
// where the canvas draws it. The canvas skips that element's text meanwhile.
//
// While the text changes, a `set` of `text` (and `h`, when the sticky grows) is
// sent about once a second, and once more when the editor closes.
import { TEXT_SEND_MS, MAX_TEXT, STICKY_PAD, STICKY_FONT } from '../limits.js';
import { h } from '../ui/dom.js';
import { readEditor, writeEditor, pastePlain } from './dom.js';
import { textOf } from './model.js';
import { LINE_H, textWidth } from '../canvas/draw/sticky.js';

export function openEditor({ view, el, tokens, label, onText, onClose, onQuickAdd, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const div = h('div', {
    className: 'board-editor', contenteditable: 'plaintext-only', role: 'textbox',
    'aria-multiline': 'true', 'aria-label': label, spellcheck: 'true',
  });
  if (div.contentEditable !== 'plaintext-only') div.contentEditable = 'true';
  writeEditor(div, textOf(el.text));
  view.domLayer.append(div);
  let current = el;
  let last = textOf(el.text);
  let timer = null;
  let closed = false;

  function place(cam = view.camera) {
    const x = (current.x - cam.x) * cam.zoom;
    const y = (current.y - cam.y) * cam.zoom;
    div.style.width = `${textWidth(current.w)}px`;
    div.style.minHeight = `${LINE_H}px`;
    div.style.font = `${STICKY_FONT}px ${tokens.font}`;
    div.style.lineHeight = `${LINE_H}px`;
    div.style.color = tokens.onTints[current.color] || tokens.text;
    div.style.transform = `translate(${x}px, ${y}px) scale(${cam.zoom}) translate(${STICKY_PAD}px, ${STICKY_PAD}px)`;
  }

  function flush() {
    if (timer !== null) { clearTimer(timer); timer = null; }
    const s = readEditor(div).slice(0, MAX_TEXT);
    if (s !== last) { last = s; onText(s); }
  }

  function input() {
    if (readEditor(div).length > MAX_TEXT) writeEditor(div, readEditor(div).slice(0, MAX_TEXT));
    if (timer === null) timer = setTimer(flush, TEXT_SEND_MS);
  }

  function keydown(e) {
    e.stopPropagation(); // board shortcuts (Space, Delete, letters) must not fire
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); close(); onQuickAdd?.(); }
  }

  div.addEventListener('input', input);
  div.addEventListener('keydown', keydown);
  div.addEventListener('keyup', (e) => e.stopPropagation());
  div.addEventListener('paste', pastePlain);
  div.addEventListener('pointerdown', (e) => e.stopPropagation());
  div.addEventListener('blur', () => { if (!closed) close(); });
  const offCamera = view.onCamera((cam) => place(cam));
  place();
  div.focus({ preventScroll: true });
  const range = document.createRange();
  range.selectNodeContents(div);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);

  function close(save = true) {
    if (closed) return;
    closed = true;
    if (save) flush();
    else if (timer !== null) clearTimer(timer);
    offCamera();
    div.remove();
    onClose(save);
  }

  return {
    id: el.id,
    // The element changed under the editor (moved, recoloured, resized).
    update(next) { current = next; place(); },
    text: () => readEditor(div),
    close,
  };
}
