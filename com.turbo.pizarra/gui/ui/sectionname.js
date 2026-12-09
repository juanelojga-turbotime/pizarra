// The name field of a section (whiteboard-product.md, section 6.6; step 6): a small
// design system TextInput over the name above the frame, opened by a
// double-click on the name or the border, by Enter, and on a new section.
// Enter or leaving the field keeps the name; Escape puts the old one back.
import { h } from './dom.js';
import { MAX_NAME } from '../limits.js';
import { toScreen } from '../canvas/camera.js';

// view: the canvas view; el: the section; boxOf(el): its name box in board units;
// onDone(name | null): the trimmed new name, or null when nothing changed.
export function openSectionName({ view, el, t, boxOf, onDone }) {
  const input = h('input', {
    className: 'pana-text-input__input', type: 'text', value: el.name, maxlength: MAX_NAME,
    'aria-label': t('section.name'), placeholder: t('section.untitled'), autocomplete: 'off', spellcheck: 'false',
  });
  const wrap = h('div', { className: 'pana-text-input pana-text-input--sm board-section-name' }, input);
  view.domLayer.append(wrap);
  let current = el;
  let done = false;

  function place() {
    const b = boxOf(current);
    if (!b) return;
    const [x, y] = toScreen(view.camera, b.x, b.y + b.h);
    // The field's bottom sits where the name's bottom is.
    wrap.style.transform = `translate(${Math.round(x)}px, ${Math.round(y - wrap.offsetHeight)}px)`;
  }

  function finish(save) {
    if (done) return;
    done = true;
    off();
    const name = input.value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, MAX_NAME);
    wrap.remove();
    onDone(save && name !== current.name ? name : null);
  }

  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
  const off = view.onCamera(() => place());
  place();
  input.focus({ preventScroll: true });
  input.select();

  return {
    id: el.id,
    update(next) { current = next; place(); },
    close(save) { finish(save); },
  };
}
