// The text tool (whiteboard-frontend.md, section 10; key T). A click makes a text
// box that grows sideways as you type; a drag makes one with a fixed width that
// wraps. New text boxes are medium. The editor opens at once; a text box left
// empty is removed when its editor closes. Then the tool goes back to Select.
import { TEXT_MEDIUM, STICKY_LINE } from '../limits.js';
import { newId, zAbove } from '../ids.js';
import { plain } from '../text/model.js';

export const MIN_FIXED_W = 40; // a dragged box narrower than this is a click

export function newTextBox(store, { x, y, w = null }) {
  const fixed = w !== null && w >= MIN_FIXED_W;
  return {
    id: newId(), type: 'text', x: Math.round(x), y: Math.round(y),
    w: fixed ? Math.round(w) : Math.ceil(TEXT_MEDIUM / 2), h: Math.ceil(TEXT_MEDIUM * STICKY_LINE),
    z: zAbove(store.zRange().top), locked: false, text: plain(''), size: 'medium', fixed_width: fixed,
  };
}
