// Issue #38: a menu trigger with a Tooltip. When the menu closes from the keys,
// the browser gives the focus back to the trigger while it still hides the menu;
// the Tooltip must wait until the hide is over, then show.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdTipWhileMenuHides } from '../../gui/ui/dom.js';

const tick = () => new Promise((r) => setTimeout(r));

function setup() {
  const layer = new EventTarget();
  const trigger = new EventTarget();
  trigger.matches = (sel) => sel === ':focus-visible';
  let shown = 0;
  let hiding = false;
  trigger._panaTooltip = { show() { if (hiding) throw new Error('show during hide'); shown += 1; } };
  globalThis.document = { activeElement: trigger };
  holdTipWhileMenuHides(trigger, layer);
  // The Tooltip's own focusin, as the design system adds it: it shows at once.
  trigger.addEventListener('focusin', () => trigger._panaTooltip.show());
  const toggle = (newState) => Object.assign(new Event('beforetoggle'), { newState });
  // The browser's hide: beforetoggle, then the focus goes back to the trigger.
  const hide = () => {
    hiding = true;
    layer.dispatchEvent(toggle('closed'));
    trigger.dispatchEvent(new Event('focusin'));
    hiding = false;
  };
  return { layer, trigger, hide, toggle, shown: () => shown };
}

test('the Tooltip does not show while the menu hides, and shows just after', async () => {
  const s = setup();
  assert.doesNotThrow(s.hide);
  assert.equal(s.shown(), 0);
  await tick();
  assert.equal(s.shown(), 1);
});

test('after the hide, a focus on the trigger shows the Tooltip as before', async () => {
  const s = setup();
  s.hide();
  await tick();
  s.trigger.dispatchEvent(new Event('focusin'));
  assert.equal(s.shown(), 2);
});

test('opening the menu holds nothing back', () => {
  const s = setup();
  s.layer.dispatchEvent(s.toggle('open'));
  s.trigger.dispatchEvent(new Event('focusin'));
  assert.equal(s.shown(), 1);
});

test('no Tooltip when the focus has left the trigger by then', async () => {
  const s = setup();
  s.hide();
  globalThis.document = { activeElement: null };
  await tick();
  assert.equal(s.shown(), 0);
});
