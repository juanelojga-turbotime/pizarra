/* Pana design system 0.1.0, built by dev/vendor_design.py. Do not edit. */
/* js/pana-base.js */
/* Pana base behaviors. Load on every page that uses the design system, before any
 * component script: `studio design` always puts it first in a trick's design/pana.js.
 *  - Input modality guard (window.PanaInput): sets data-pana-input="touch|mouse|keyboard"
 *    on <html> and data-pana-pressed on touch, which component CSS uses for hover and press.
 *  - Haptics (window.PanaHaptics): asks the Pana app for press feedback. The app owns
 *    native capabilities; a trick never vibrates itself. Put data-pana-haptic="press" on a
 *    button that commits something (Save, Done, Delete), or call PanaHaptics.press().
 * No framework, no build step.
 */

/* Shared input modality guard. Load once alongside component CSS.
 * CSS capability queries provide the no-JS baseline; pointer events distinguish
 * touch from mouse on hybrids without compatibility mouse-event sticky hover.
 */
(function () {
  'use strict';
  if (window.PanaInput) return;
  window.PanaInput = true;
  var root = document.documentElement, touch = null, pressed = [];
  function clearPress() {
    pressed.forEach(function (el) { el.removeAttribute('data-pana-pressed'); });
    pressed = [];
  }
  function cancel() {
    clearPress();
    if (touch) root.setAttribute('data-pana-touch-cancelled', '');
  }
  function modality(e) {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      root.setAttribute('data-pana-input', 'touch');
    } else if (e.pointerType === 'mouse' && !touch) {
      root.setAttribute('data-pana-input', 'mouse');
    }
  }
  document.addEventListener('pointerdown', function (e) {
    clearPress();
    modality(e);
    root.removeAttribute('data-pana-touch-cancelled');
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      touch = {id: e.pointerId, x: e.clientX, y: e.clientY};
      // Mirror the native active ancestry; never capture or prevent scrolling.
      for (var el = e.target; el && el !== root; el = el.parentElement) {
        el.setAttribute('data-pana-pressed', '');
        pressed.push(el);
      }
    }
  }, {capture: true, passive: true});
  document.addEventListener('pointermove', function (e) {
    modality(e);
    if (touch && e.pointerId === touch.id && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 8) cancel();
  }, {capture: true, passive: true});
  document.addEventListener('pointercancel', function (e) {
    if (touch && e.pointerId === touch.id) { cancel(); touch = null; }
  }, true);
  document.addEventListener('pointerup', function (e) {
    if (touch && e.pointerId === touch.id) { cancel(); touch = null; }
  }, true);
  document.addEventListener('scroll', cancel, {capture: true, passive: true});
  document.addEventListener('keydown', function (e) {
    root.removeAttribute('data-pana-touch-cancelled');
    // Hardware keyboard navigation brings focus rings back on touch devices.
    if (/^(Tab|Arrow|Enter$| $|Escape$|Home$|End$)/.test(e.key) && !touch) root.setAttribute('data-pana-input', 'keyboard');
  }, true);
  window.addEventListener('blur', function () { cancel(); touch = null; });
}());

/* Haptics. Outside the Pana app (a plain browser tab) it does nothing. */
(function () {
  'use strict';
  if (window.PanaHaptics) return;
  function press() {
    if (window.parent === window) return;
    // The message type is the app's protocol; it predates the pana- names.
    window.parent.postMessage({ type: 'paco:haptic', feedback: 'press' }, '*');
  }
  window.PanaHaptics = { press: press };
  // Capture phase, before an async action disables its button. Never delays the action.
  document.addEventListener('click', function (event) {
    var button = event.target.closest && event.target.closest('[data-pana-haptic="press"]');
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return;
    press();
  }, true);
}());
/* components/banner/banner.js */
/* Dismiss the frame and move focus to the next banner action, as in the static kit. */
document.addEventListener('click', function (event) {
  var button = event.target.closest('[data-pana-banner-dismiss]');
  if (!button) return;
  var frame = button.closest('.pana-banner-frame');
  if (!frame) return;
  var next = frame.nextElementSibling;
  frame.remove();
  if (next) next.querySelector('button')?.focus();
});
/* components/toast/toast.js */
/* Toast: PanaToast.show({message, action?, onAction?, duration?=5000}) -> {dismiss}. */
(function () {
  var region;
  function show(o) {
    if (!region) {
      region = document.createElement('div'); region.className = 'pana-toast-region';
      region.setAttribute('aria-live', 'polite'); document.body.appendChild(region);
    }
    var t = document.createElement('div'); t.className = 'pana-toast pana-toast--entering'; t.setAttribute('role', 'status');
    var m = document.createElement('span'); m.className = 'pana-toast__message'; m.textContent = o.message; t.appendChild(m);
    var timer, done = false;
    function dismiss() {
      if (done) return; done = true; clearTimeout(timer);
      t.classList.add('pana-toast--leaving');
      setTimeout(function () { t.remove(); }, 250);
    }
    if (o.action) {
      var a = document.createElement('button'); a.type = 'button'; a.className = 'pana-toast__action'; a.textContent = o.action;
      a.onclick = function () { if (o.onAction) o.onAction(); dismiss(); };
      t.appendChild(a);
    }
    var x = document.createElement('button'); x.type = 'button'; x.className = 'pana-toast__close'; x.setAttribute('aria-label', 'Dismiss');
    x.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" data-icon="cancel-01"><path d="M18.9991 19L5 5.00098" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"/><path d="M19 5L5.00092 18.999" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"/></svg>';
    x.onclick = dismiss; t.appendChild(x);
    function arm() { timer = setTimeout(dismiss, o.duration || 5000); }
    t.addEventListener('mouseenter', function () { clearTimeout(timer); });
    t.addEventListener('mouseleave', arm);
    region.appendChild(t);
    requestAnimationFrame(function () { requestAnimationFrame(function () { t.classList.remove('pana-toast--entering'); }); });
    arm();
    return { dismiss: dismiss, el: t };
  }
  window.PanaToast = { show: show };
})();
/* components/textinput/textinput.js */
/* TextInput: clicking anywhere in the box focuses the input; a __clear
   button empties it (firing a real "input" event) and hides while empty;
   aria-disabled inputs ignore typing. Auto-attaches to .pana-text-input,
   or call PanaTextInput.attach(el). */
(function () {
  function attach(box) {
    if (box._panaTextInput) return;
    box._panaTextInput = true;
    var input = box.querySelector('.pana-text-input__input');
    var clear = box.querySelector('.pana-text-input__clear');
    if (!input) return;
    function sync() {
      if (clear) clear.hidden = input.value === '' || input.getAttribute('aria-disabled') === 'true' || input.readOnly;
    }
    box.addEventListener('mousedown', function (e) {
      if (e.target === input || e.target.closest('button')) return;
      e.preventDefault();
      input.focus();
    });
    input.addEventListener('input', sync);
    if (clear) clear.addEventListener('click', function () {
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    });
    sync();
  }
  window.PanaTextInput = { attach: attach };
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.pana-text-input').forEach(attach);
  });
})();
/* components/textarea/textarea.js */
/* TextArea autosize: textarea[data-pana-autosize] grows to fit (max via CSS max-height). */
(function () {
  function fit(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
  document.addEventListener('input', function (e) { if (e.target.matches('textarea[data-pana-autosize]')) fit(e.target); });
  window.PanaTextArea = { fit: fit };
})();
