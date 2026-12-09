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
/* js/pana-icons.js */
/*
 * Pana icons: the Huge Icons (hugeicons.com) free stroke-rounded set, vendored.
 *
 *   All icons come from Huge Icons. Never hand-draw or use another library.
 *
 * Source SVGs live in icons/hugeicons/<name>.svg (MIT, see icons/hugeicons/LICENSE.md).
 * No CDN at runtime. To add one: take it from @hugeicons/core-free-icons, drop the
 * SVG in icons/hugeicons/ and add it here.
 *
 *   PanaIcons.svg('arrow-left-01', 'pana-icon pana-icon--sm')  -> '<svg ...>'
 */
(function () {
  var P = {
    "add-01": "<path d=\"M12.001 4.00101V20.001\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M20.001 12.001L4.00098 12.001\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "alert-02": "<path d=\"M13.9248 21H10.0752C5.44476 21 3.12955 21 2.27636 19.4939C1.42317 17.9879 2.60736 15.9914 4.97574 11.9985L6.90057 8.75333C9.17559 4.91778 10.3131 3 12 3C13.6869 3 14.8244 4.91777 17.0994 8.75332L19.0243 11.9985C21.3926 15.9914 22.5768 17.9879 21.7236 19.4939C20.8704 21 18.5552 21 13.9248 21Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M12 9V13\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M12.125 16.75H12M12.25 16.75C12.25 16.8881 12.1381 17 12 17C11.8619 17 11.75 16.8881 11.75 16.75C11.75 16.6119 11.8619 16.5 12 16.5C12.1381 16.5 12.25 16.6119 12.25 16.75Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "archive-02": "<path d=\"M3.3902 21H14.7548C16.8059 21 17.8314 21 18.6101 20.449C19.3889 19.898 19.7302 18.931 20.4128 16.9969L21.8783 12.8448L21.8934 12.8015C21.9615 12.6013 21.9974 12.3916 21.9998 12.1802L21.9999 12.1344C21.9999 12.0096 21.9999 11.9472 21.9972 11.8945C21.9432 10.8729 21.127 10.0567 20.1054 10.0028C20.0527 10 19.9903 10 19.8655 10H11.7893C9.49251 10 8.3441 10 7.52307 10.6554C6.70204 11.3107 6.44753 12.4306 5.93851 14.6703L4.74588 19.9179C4.60203 20.5508 4.03931 21 3.3902 21ZM3.3902 21C2.62238 21 1.99994 20.3776 1.99994 19.6097V7C1.99994 5.11438 1.99994 4.17157 2.58573 3.58579C3.17151 3 4.11432 3 5.99994 3H6.51897C6.97961 3 7.20993 3 7.4115 3.09441C7.61307 3.18882 7.76052 3.36576 8.05541 3.71963L9.35603 5.28037C9.65092 5.63424 9.79837 5.81118 9.99994 5.90559C10.2015 6 10.4318 6 10.8925 6H11.1962\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M10.4999 10L11.7199 4.30666C11.8833 3.5445 12.5568 3 13.3363 3C13.4451 3 13.5537 3.01075 13.6604 3.0321L19.7211 4.24423C20.4647 4.39295 20.9999 5.04585 20.9999 5.80416C20.9999 5.93423 20.984 6.06381 20.9524 6.18999L19.9999 10\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "arrow-down-01": "<path d=\"M18 9.00005C18 9.00005 13.5811 15 12 15C10.4188 15 6 9 6 9\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "arrow-down-02": "<path d=\"M12 18.502V5.00195\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M18 13.002C18 13.002 13.5811 19.0019 12 19.002C10.4188 19.002 6 13.002 6 13.002\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "arrow-left-01": "<path d=\"M15 6C15 6 9.00001 10.4189 9 12C8.99999 13.5812 15 18 15 18\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "arrow-left-02": "<path d=\"M5.5 12.002H19\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M10.9999 18.002C10.9999 18.002 4.99998 13.583 4.99997 12.0019C4.99996 10.4208 11 6.00195 11 6.00195\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "arrow-right-01": "<path d=\"M9.00005 6C9.00005 6 15 10.4189 15 12C15 13.5812 9 18 9 18\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "arrow-right-02": "<path d=\"M18.5 12L4.99997 12\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M13 18C13 18 19 13.5811 19 12C19 10.4188 13 6 13 6\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "arrow-up-01": "<path d=\"M17.9998 15C17.9998 15 13.5809 9.00001 11.9998 9C10.4187 8.99999 5.99985 15 5.99985 15\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "arrow-up-02": "<path d=\"M12 5.5V19\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M18 11C18 11 13.5811 5.00001 12 5C10.4188 4.99999 6 11 6 11\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "at": "<path d=\"M15.6 8.40033V12.9003C15.6 14.3915 16.8088 15.6003 18.3 15.6003C19.7912 15.6003 21 14.3915 21 12.9003V12C21 7.02944 16.9706 3 12 3C7.02944 3 3 7.02944 3 12C3 16.9706 7.02944 21 12 21C14.0265 21 15.8965 20.3302 17.4009 19.2M15.6 12.0003C15.6 13.9886 13.9882 15.6003 12 15.6003C10.0118 15.6003 8.4 13.9886 8.4 12.0003C8.4 10.0121 10.0118 8.40033 12 8.40033C13.9882 8.40033 15.6 10.0121 15.6 12.0003Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/>",
    "attachment-01": "<path d=\"M9.5 8V14.5C9.5 15.8807 10.6193 17 12 17C13.3807 17 14.5 15.8807 14.5 14.5V6.5C14.5 4.01472 12.4853 2 10 2C7.51472 2 5.5 4.01472 5.5 6.5V15.5C5.5 19.0899 8.41015 22 12 22C15.5899 22 18.5 19.0899 18.5 15.5V6\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "bold": "<path d=\"M13 4H10C8.11438 4 7.17157 4 6.58579 4.58579C6 5.17157 6 6.11438 6 8V12H13C15.2091 12 17 10.2091 17 8C17 5.79086 15.2091 4 13 4Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M14 12H6V16C6 17.8856 6 18.8284 6.58579 19.4142C7.17157 20 8.11438 20 10 20H14C16.2091 20 18 18.2091 18 16C18 13.7909 16.2091 12 14 12Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "bookmark-02": "<path d=\"M4.5 18.212V8.23515C4.5 5.53157 4.5 4.17979 5.32376 3.33989C6.14752 2.5 7.47335 2.5 10.125 2.5H13.875C16.5267 2.5 17.8525 2.5 18.6762 3.33989C19.5 4.17979 19.5 5.53158 19.5 8.23515V18.212C19.5 20.1274 19.5 21.0852 18.8987 21.4076C18.2975 21.7301 17.5234 21.1875 15.9753 20.1024L14.1245 18.805C13.0964 18.0843 12.5824 17.724 12 17.724C11.4176 17.724 10.9036 18.0843 9.87552 18.805L8.02469 20.1024C6.47657 21.1875 5.70252 21.7301 5.10126 21.4076C4.5 21.0852 4.5 20.1274 4.5 18.212Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M10 7H14\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "bookmark-add-02": "<path d=\"M19 12V18.212C19 20.1274 19 21.0852 18.3987 21.4076C17.7975 21.7301 17.0234 21.1875 15.4753 20.1024L13.6245 18.805C12.5964 18.0843 12.0824 17.724 11.5 17.724C10.9176 17.724 10.4036 18.0843 9.37552 18.805L7.52469 20.1024C5.97657 21.1875 5.20252 21.7301 4.60126 21.4076C4 21.0852 4 20.1274 4 18.212V8.23515C4 5.53157 4 4.17979 4.82376 3.33989C5.64752 2.5 6.97335 2.5 9.625 2.5H11.5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M17 2.5V5.5M17 5.5V8.5M17 5.5H14M17 5.5H20\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "calendar-03": "<path d=\"M16 2V6M8 2V6\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M13 4H11C7.22876 4 5.34315 4 4.17157 5.17157C3 6.34315 3 8.22876 3 12V14C3 17.7712 3 19.6569 4.17157 20.8284C5.34315 22 7.22876 22 11 22H13C16.7712 22 18.6569 22 19.8284 20.8284C21 19.6569 21 17.7712 21 14V12C21 8.22876 21 6.34315 19.8284 5.17157C18.6569 4 16.7712 4 13 4Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M3 10H21\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M12.1258 14H12.0008M12.1258 18H12.0008M7.625 14H7.5M7.625 18H7.5M16.625 14H16.5M12.2508 14C12.2508 14.1381 12.1389 14.25 12.0008 14.25C11.8628 14.25 11.7508 14.1381 11.7508 14C11.7508 13.8619 11.8628 13.75 12.0008 13.75C12.1389 13.75 12.2508 13.8619 12.2508 14ZM12.2508 18C12.2508 18.1381 12.1389 18.25 12.0008 18.25C11.8628 18.25 11.7508 18.1381 11.7508 18C11.7508 17.8619 11.8628 17.75 12.0008 17.75C12.1389 17.75 12.2508 17.8619 12.2508 18ZM7.75 14C7.75 14.1381 7.63807 14.25 7.5 14.25C7.36193 14.25 7.25 14.1381 7.25 14C7.25 13.8619 7.36193 13.75 7.5 13.75C7.63807 13.75 7.75 13.8619 7.75 14ZM7.75 18C7.75 18.1381 7.63807 18.25 7.5 18.25C7.36193 18.25 7.25 18.1381 7.25 18C7.25 17.8619 7.36193 17.75 7.5 17.75C7.63807 17.75 7.75 17.8619 7.75 18ZM16.75 14C16.75 14.1381 16.6381 14.25 16.5 14.25C16.3619 14.25 16.25 14.1381 16.25 14C16.25 13.8619 16.3619 13.75 16.5 13.75C16.6381 13.75 16.75 13.8619 16.75 14Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "cancel-01": "<path d=\"M18.9991 19L5 5.00098\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M19 5L5.00092 18.999\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "cancel-circle": "<path d=\"M22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22C17.5228 22 22 17.5228 22 12Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M14.9994 15L12 12.0003M12 12.0003L9 9M12 12.0003L9.00064 15M12 12.0003L15 9\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "checkmark-circle-02": "<path d=\"M22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22C17.5228 22 22 17.5228 22 12Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M8 12.5L10.5 15L16 9\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "clipboard": "<path d=\"M17.0235 3.03358L16.0689 2.77924C13.369 2.05986 12.019 1.70018 10.9555 2.31074C9.89196 2.9213 9.53023 4.26367 8.80678 6.94841L7.78366 10.7452C7.0602 13.4299 6.69848 14.7723 7.3125 15.8298C7.92652 16.8874 9.27651 17.247 11.9765 17.9664L12.9311 18.2208C15.631 18.9401 16.981 19.2998 18.0445 18.6893C19.108 18.0787 19.4698 16.7363 20.1932 14.0516L21.2163 10.2548C21.9398 7.57005 22.3015 6.22768 21.6875 5.17016C21.0735 4.11264 19.7235 3.75295 17.0235 3.03358Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M16.8538 7.43306C16.8538 8.24714 16.1901 8.90709 15.3714 8.90709C14.5527 8.90709 13.889 8.24714 13.889 7.43306C13.889 6.61898 14.5527 5.95904 15.3714 5.95904C16.1901 5.95904 16.8538 6.61898 16.8538 7.43306Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M12 20.9463L11.0477 21.2056C8.35403 21.9391 7.00722 22.3059 5.94619 21.6833C4.88517 21.0608 4.52429 19.6921 3.80253 16.9547L2.78182 13.0834C2.06006 10.346 1.69918 8.97731 2.31177 7.89904C2.84167 6.96631 4 7.00027 5.5 7.00015\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/>",
    "clock-01": "<circle cx=\"12\" cy=\"12\" r=\"10\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M12 8V12L14 14\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "dashed-line-circle": "<path d=\"M14 2.20004C13.3538 2.06886 12.6849 2 12 2C11.3151 2 10.6462 2.06886 10 2.20004M21.8 10C21.9311 10.6462 22 11.3151 22 12C22 12.6849 21.9311 13.3538 21.8 14M14 21.8C13.3538 21.9311 12.6849 22 12 22C11.3151 22 10.6462 21.9311 10 21.8M2.20004 14C2.06886 13.3538 2 12.6849 2 12C2 11.3151 2.06886 10.6462 2.20004 10M17.5 3.64702C18.6332 4.39469 19.6053 5.36678 20.353 6.5M20.353 17.5C19.6053 18.6332 18.6332 19.6053 17.5 20.353M6.5 20.353C5.36678 19.6053 4.39469 18.6332 3.64702 17.5M3.64702 6.5C4.39469 5.36678 5.36678 4.39469 6.5 3.64702\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "delete-02": "<path d=\"M18.8516 16.3743L19.5 6H4.5L5.14839 16.3743C5.315 19.0401 5.39831 20.373 6.26426 21.1865C7.13021 22 8.46571 22 11.1367 22H12.8633C15.5343 22 16.8698 22 17.7357 21.1865C18.6017 20.373 18.685 19.0401 18.8516 16.3743Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M16 6H21M16 6L15.3778 4.34082C15.0007 3.33524 14.8122 2.83245 14.4402 2.50292C14.3213 2.39765 14.1904 2.3069 14.0501 2.2326C13.6109 2 13.074 2 12 2C10.926 2 10.3891 2 9.9499 2.2326C9.8096 2.3069 9.67865 2.39765 9.55982 2.50292C9.18783 2.83245 8.99928 3.33524 8.62219 4.34082L8 6M16 6H8M3 6H8\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M9.5 11V17M14.5 11V17\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "download-04": "<path d=\"M16.9504 12.1817C17.1981 12.814 16.5076 13.5726 15.1267 15.0899C13.6702 16.6902 12.9201 17.4904 12 17.5C11.0799 17.4904 10.3298 16.6902 8.87331 15.0899C7.49239 13.5726 6.80193 12.814 7.04964 12.1817C7.05868 12.1586 7.06851 12.1359 7.0791 12.1135C7.34928 11.542 8.24477 11.5029 10 11.5002V4.99998C10 4.53501 10 4.30253 10.0511 4.11179C10.1898 3.59414 10.5941 3.1898 11.1118 3.05111C11.3025 3 11.535 3 12 3C12.4649 3 12.6974 3 12.8882 3.05111C13.4058 3.1898 13.8102 3.59414 13.9489 4.11179C14 4.30253 14 4.53501 14 4.99998V11.5002C15.7552 11.5029 16.6507 11.542 16.9209 12.1135C16.9315 12.1359 16.9413 12.1586 16.9504 12.1817Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M5.00006 21H19.0001\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "drag-drop-vertical": "<path d=\"M16 6C16 6.55228 15.5523 7 15 7C14.4477 7 14 6.55228 14 6C14 5.44772 14.4477 5 15 5C15.5523 5 16 5.44772 16 6Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M10 6C10 6.55228 9.55228 7 9 7C8.44772 7 8 6.55228 8 6C8 5.44772 8.44772 5 9 5C9.55228 5 10 5.44772 10 6Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M16 18C16 18.5523 15.5523 19 15 19C14.4477 19 14 18.5523 14 18C14 17.4477 14.4477 17 15 17C15.5523 17 16 17.4477 16 18Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M16 12C16 12.5523 15.5523 13 15 13C14.4477 13 14 12.5523 14 12C14 11.4477 14.4477 11 15 11C15.5523 11 16 11.4477 16 12Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M10 18C10 18.5523 9.55228 19 9 19C8.44772 19 8 18.5523 8 18C8 17.4477 8.44772 17 9 17C9.55228 17 10 17.4477 10 18Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M10 12C10 12.5523 9.55228 13 9 13C8.44772 13 8 12.5523 8 12C8 11.4477 8.44772 11 9 11C9.55228 11 10 11.4477 10 12Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "favourite": "<path d=\"M2 8.69444C2 13.0348 7.58942 17.858 10.4107 19.9677C11.3601 20.6776 12.6399 20.6776 13.5893 19.9677C16.4106 17.858 22 13.0348 22 8.69444C22 5.82563 19.8947 3.5 17 3.5C15.5 3.5 14 4 12 6C10 4 8.5 3.5 7 3.5C4.10526 3.5 2 5.82563 2 8.69444Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "file-01": "<path d=\"M8 7L16 7\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M8 11L12 11\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M13 21.5V21C13 18.1716 13 16.7574 13.8787 15.8787C14.7574 15 16.1716 15 19 15H19.5M20 13.3431V10C20 6.22876 20 4.34315 18.8284 3.17157C17.6569 2 15.7712 2 12 2C8.22877 2 6.34315 2 5.17157 3.17157C4 4.34314 4 6.22876 4 10L4 14.5442C4 17.7892 4 19.4117 4.88607 20.5107C5.06508 20.7327 5.26731 20.9349 5.48933 21.1139C6.58831 22 8.21082 22 11.4558 22C12.1614 22 12.5141 22 12.8372 21.886C12.9044 21.8623 12.9702 21.835 13.0345 21.8043C13.3436 21.6564 13.593 21.407 14.0919 20.9081L18.8284 16.1716C19.4065 15.5935 19.6955 15.3045 19.8478 14.9369C20 14.5694 20 14.1606 20 13.3431Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "filter": "<path d=\"M8.85746 12.5061C6.36901 10.6456 4.59564 8.59915 3.62734 7.44867C3.3276 7.09253 3.22938 6.8319 3.17033 6.3728C2.96811 4.8008 2.86701 4.0148 3.32795 3.5074C3.7889 3 4.60404 3 6.23433 3H17.7657C19.396 3 20.2111 3 20.672 3.5074C21.133 4.0148 21.0319 4.8008 20.8297 6.37281C20.7706 6.83191 20.6724 7.09254 20.3726 7.44867C19.403 8.60062 17.6261 10.6507 15.1326 12.5135C14.907 12.6821 14.7583 12.9567 14.7307 13.2614C14.4837 15.992 14.2559 17.4876 14.1141 18.2442C13.8853 19.4657 12.1532 20.2006 11.226 20.8563C10.6741 21.2466 10.0043 20.782 9.93278 20.1778C9.79643 19.0261 9.53961 16.6864 9.25927 13.2614C9.23409 12.9539 9.08486 12.6761 8.85746 12.5061Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "filter-horizontal": "<path d=\"M3 7H6\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M3 17H9\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M18 17L21 17\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M15 7L21 7\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M6 7C6 6.06812 6 5.60218 6.15224 5.23463C6.35523 4.74458 6.74458 4.35523 7.23463 4.15224C7.60218 4 8.06812 4 9 4C9.93188 4 10.3978 4 10.7654 4.15224C11.2554 4.35523 11.6448 4.74458 11.8478 5.23463C12 5.60218 12 6.06812 12 7C12 7.93188 12 8.39782 11.8478 8.76537C11.6448 9.25542 11.2554 9.64477 10.7654 9.84776C10.3978 10 9.93188 10 9 10C8.06812 10 7.60218 10 7.23463 9.84776C6.74458 9.64477 6.35523 9.25542 6.15224 8.76537C6 8.39782 6 7.93188 6 7Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M12 17C12 16.0681 12 15.6022 12.1522 15.2346C12.3552 14.7446 12.7446 14.3552 13.2346 14.1522C13.6022 14 14.0681 14 15 14C15.9319 14 16.3978 14 16.7654 14.1522C17.2554 14.3552 17.6448 14.7446 17.8478 15.2346C18 15.6022 18 16.0681 18 17C18 17.9319 18 18.3978 17.8478 18.7654C17.6448 19.2554 17.2554 19.6448 16.7654 19.8478C16.3978 20 15.9319 20 15 20C14.0681 20 13.6022 20 13.2346 19.8478C12.7446 19.6448 12.3552 19.2554 12.1522 18.7654C12 18.3978 12 17.9319 12 17Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/>",
    "grid-view": "<path d=\"M3.88884 9.66294C4.39329 10 5.09552 10 6.49998 10C7.90445 10 8.60668 10 9.11113 9.66294C9.32951 9.51702 9.51701 9.32952 9.66292 9.11114C9.99998 8.60669 9.99998 7.90446 9.99998 6.5C9.99998 5.09554 9.99998 4.39331 9.66292 3.88886C9.51701 3.67048 9.32951 3.48298 9.11113 3.33706C8.60668 3 7.90445 3 6.49998 3C5.09552 3 4.39329 3 3.88884 3.33706C3.67046 3.48298 3.48296 3.67048 3.33705 3.88886C2.99998 4.39331 2.99998 5.09554 2.99998 6.5C2.99998 7.90446 2.99998 8.60669 3.33705 9.11114C3.48296 9.32952 3.67046 9.51702 3.88884 9.66294Z\" stroke=\"currentColor\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M14.8888 9.66294C15.3933 10 16.0955 10 17.5 10C18.9044 10 19.6067 10 20.1111 9.66294C20.3295 9.51702 20.517 9.32952 20.6629 9.11114C21 8.60669 21 7.90446 21 6.5C21 5.09554 21 4.39331 20.6629 3.88886C20.517 3.67048 20.3295 3.48298 20.1111 3.33706C19.6067 3 18.9044 3 17.5 3C16.0955 3 15.3933 3 14.8888 3.33706C14.6705 3.48298 14.483 3.67048 14.337 3.88886C14 4.39331 14 5.09554 14 6.5C14 7.90446 14 8.60669 14.337 9.11114C14.483 9.32952 14.6705 9.51702 14.8888 9.66294Z\" stroke=\"currentColor\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M3.88884 20.6629C4.39329 21 5.09552 21 6.49998 21C7.90445 21 8.60668 21 9.11113 20.6629C9.32951 20.517 9.51701 20.3295 9.66292 20.1111C9.99998 19.6067 9.99998 18.9045 9.99998 17.5C9.99998 16.0955 9.99998 15.3933 9.66292 14.8889C9.51701 14.6705 9.32951 14.483 9.11113 14.3371C8.60668 14 7.90445 14 6.49998 14C5.09552 14 4.39329 14 3.88884 14.3371C3.67046 14.483 3.48296 14.6705 3.33705 14.8889C2.99998 15.3933 2.99998 16.0955 2.99998 17.5C2.99998 18.9045 2.99998 19.6067 3.33705 20.1111C3.48296 20.3295 3.67046 20.517 3.88884 20.6629Z\" stroke=\"currentColor\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M14.8888 20.6629C15.3933 21 16.0955 21 17.5 21C18.9044 21 19.6067 21 20.1111 20.6629C20.3295 20.517 20.517 20.3295 20.6629 20.1111C21 19.6067 21 18.9045 21 17.5C21 16.0955 21 15.3933 20.6629 14.8889C20.517 14.6705 20.3295 14.483 20.1111 14.3371C19.6067 14 18.9044 14 17.5 14C16.0955 14 15.3933 14 14.8888 14.3371C14.6705 14.483 14.483 14.6705 14.337 14.8889C14 15.3933 14 16.0955 14 17.5C14 18.9045 14 19.6067 14.337 20.1111C14.483 20.3295 14.6705 20.517 14.8888 20.6629Z\" stroke=\"currentColor\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "home-01": "<path d=\"M3 11.9896V14.5C3 17.7998 3 19.4497 4.02513 20.4749C5.05025 21.5 6.70017 21.5 10 21.5H14C17.2998 21.5 18.9497 21.5 19.9749 20.4749C21 19.4497 21 17.7998 21 14.5V11.9896C21 10.3083 21 9.46773 20.6441 8.74005C20.2882 8.01237 19.6247 7.49628 18.2976 6.46411L16.2976 4.90855C14.2331 3.30285 13.2009 2.5 12 2.5C10.7991 2.5 9.76689 3.30285 7.70242 4.90855L5.70241 6.46411C4.37533 7.49628 3.71179 8.01237 3.3559 8.74005C3 9.46773 3 10.3083 3 11.9896Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "image-01": "<circle cx=\"7.5\" cy=\"7.5\" r=\"1.5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M2.5 12C2.5 7.52166 2.5 5.28249 3.89124 3.89124C5.28249 2.5 7.52166 2.5 12 2.5C16.4783 2.5 18.7175 2.5 20.1088 3.89124C21.5 5.28249 21.5 7.52166 21.5 12C21.5 16.4783 21.5 18.7175 20.1088 20.1088C18.7175 21.5 16.4783 21.5 12 21.5C7.52166 21.5 5.28249 21.5 3.89124 20.1088C2.5 18.7175 2.5 16.4783 2.5 12Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M5 21C9.37246 15.775 14.2741 8.88406 21.4975 13.5424\" stroke=\"currentColor\" stroke-width=\"1.5\"/>",
    "inbox": "<path d=\"M2.5 12C2.5 7.52166 2.5 5.28249 3.89124 3.89124C5.28249 2.5 7.52166 2.5 12 2.5C16.4783 2.5 18.7175 2.5 20.1088 3.89124C21.5 5.28249 21.5 7.52166 21.5 12C21.5 16.4783 21.5 18.7175 20.1088 20.1088C18.7175 21.5 16.4783 21.5 12 21.5C7.52166 21.5 5.28249 21.5 3.89124 20.1088C2.5 18.7175 2.5 16.4783 2.5 12Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M21.5 13.5H16.5743C15.7322 13.5 15.0706 14.2036 14.6995 14.9472C14.2963 15.7551 13.4889 16.5 12 16.5C10.5111 16.5 9.70373 15.7551 9.30054 14.9472C8.92942 14.2036 8.26777 13.5 7.42566 13.5H2.5\" stroke=\"currentColor\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "information-circle": "<circle cx=\"12\" cy=\"12\" r=\"10\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M12 16V12\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M12.125 8.25H12M12.25 8.25C12.25 8.11193 12.1381 8 12 8C11.8619 8 11.75 8.11193 11.75 8.25C11.75 8.38807 11.8619 8.5 12 8.5C12.1381 8.5 12.25 8.38807 12.25 8.25Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "italic": "<path d=\"M10.6667 4H20\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/><path d=\"M7.99872 20L15.9987 4\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/><path d=\"M3.99872 20L13.3321 20\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/>",
    "layout-three-column": "<path d=\"M20.1088 3.89124C21.5 5.28249 21.5 7.52166 21.5 12C21.5 16.4783 21.5 18.7175 20.1088 20.1088C18.7175 21.5 16.4783 21.5 12 21.5C7.52166 21.5 5.28249 21.5 3.89124 20.1088C2.5 18.7175 2.5 16.4783 2.5 12C2.5 7.52166 2.5 5.28249 3.89124 3.89124C5.28249 2.5 7.52166 2.5 12 2.5C16.4783 2.5 18.7175 2.5 20.1088 3.89124Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M8.5 2.5V21.5\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M15.5 2.5V21.5\" stroke=\"currentColor\" stroke-width=\"1.5\"/>",
    "left-to-right-list-bullet": "<path d=\"M8 5.5L20 5.5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/><path d=\"M8 12.5L20 12.5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/><path d=\"M8 19.5L20 19.5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/><path d=\"M4.375 5.5H4.25M4.5 5.5C4.5 5.63807 4.38807 5.75 4.25 5.75C4.11193 5.75 4 5.63807 4 5.5C4 5.36193 4.11193 5.25 4.25 5.25C4.38807 5.25 4.5 5.36193 4.5 5.5Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M4.375 12.5H4.25M4.5 12.5C4.5 12.6381 4.38807 12.75 4.25 12.75C4.11193 12.75 4 12.6381 4 12.5C4 12.3619 4.11193 12.25 4.25 12.25C4.38807 12.25 4.5 12.3619 4.5 12.5Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M4.375 19.5H4.25M4.5 19.5C4.5 19.6381 4.38807 19.75 4.25 19.75C4.11193 19.75 4 19.6381 4 19.5C4 19.3619 4.11193 19.25 4.25 19.25C4.38807 19.25 4.5 19.3619 4.5 19.5Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "link-01": "<path d=\"M9.14339 10.691L9.35031 10.4841C11.329 8.50532 14.5372 8.50532 16.5159 10.4841C18.4947 12.4628 18.4947 15.671 16.5159 17.6497L13.6497 20.5159C11.671 22.4947 8.46279 22.4947 6.48405 20.5159C4.50532 18.5372 4.50532 15.329 6.48405 13.3503L6.9484 12.886\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/><path d=\"M17.0516 11.114L17.5159 10.6497C19.4947 8.67095 19.4947 5.46279 17.5159 3.48405C15.5372 1.50532 12.329 1.50532 10.3503 3.48405L7.48405 6.35031C5.50532 8.32904 5.50532 11.5372 7.48405 13.5159C9.46279 15.4947 12.671 15.4947 14.6497 13.5159L14.8566 13.309\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/>",
    "link-square-02": "<path d=\"M11.0991 3.00012C7.45013 3.00669 5.53932 3.09629 4.31817 4.31764C3.00034 5.63568 3.00034 7.75704 3.00034 11.9997C3.00034 16.2424 3.00034 18.3638 4.31817 19.6818C5.63599 20.9999 7.75701 20.9999 11.9991 20.9999C16.241 20.9999 18.3621 20.9999 19.6799 19.6818C20.901 18.4605 20.9906 16.5493 20.9972 12.8998\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M20.556 3.49612L11.0487 13.0586M20.556 3.49612C20.062 3.00151 16.7343 3.04761 16.0308 3.05762M20.556 3.49612C21.05 3.99074 21.0039 7.32273 20.9939 8.02714\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "mail-01": "<path d=\"M2 6L8.91302 9.91697C11.4616 11.361 12.5384 11.361 15.087 9.91697L22 6\" stroke=\"currentColor\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M2.01577 13.4756C2.08114 16.5412 2.11383 18.0739 3.24496 19.2094C4.37608 20.3448 5.95033 20.3843 9.09883 20.4634C11.0393 20.5122 12.9607 20.5122 14.9012 20.4634C18.0497 20.3843 19.6239 20.3448 20.7551 19.2094C21.8862 18.0739 21.9189 16.5412 21.9842 13.4756C22.0053 12.4899 22.0053 11.5101 21.9842 10.5244C21.9189 7.45886 21.8862 5.92609 20.7551 4.79066C19.6239 3.65523 18.0497 3.61568 14.9012 3.53657C12.9607 3.48781 11.0393 3.48781 9.09882 3.53656C5.95033 3.61566 4.37608 3.65521 3.24495 4.79065C2.11382 5.92608 2.08114 7.45885 2.01576 10.5244C1.99474 11.5101 1.99475 12.4899 2.01577 13.4756Z\" stroke=\"currentColor\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "menu-01": "<path d=\"M4 5L20 5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M4 12L20 12\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M4 19L20 19\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "message-01": "<path d=\"M21.9598 12.9919C21.6856 17.2342 18.3536 20.6134 14.1706 20.8915C13.4574 20.9389 12.7285 21.001 12 21.001C10.4054 21.001 8.95127 20.8637 7.44544 20.2902C7.44544 20.2902 5.56108 21.7589 3.69962 21.4587C3.31009 21.3959 3.11532 21.3644 3.00091 21.1343C2.8865 20.9042 3.00788 20.6756 3.25063 20.2185C3.65964 19.4483 3.92248 18.6737 3.80076 17.8306C3.73703 17.3892 3.50433 16.9974 3.27644 16.6136L3.26529 16.5948C2.62637 15.5188 2.12462 14.2975 2.04024 12.9919C1.98659 12.1617 1.98659 11.3019 2.04024 10.4717C2.31441 6.22935 5.64639 2.85011 9.8294 2.57205C11.2536 2.47738 12.7435 2.47719 14.1706 2.57205C18.3536 2.85011 21.6856 6.22935 21.9598 10.4717C22.0134 11.3019 22.0134 12.1617 21.9598 12.9919Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M8.75 14.501H15.25M8.75 9.50098H12.25\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "mic-01": "<path d=\"M7 6.5C7 4.01472 9.01472 2 11.5 2C13.9853 2 16 4.01472 16 6.5V11.5C16 13.9853 13.9853 16 11.5 16C9.01472 16 7 13.9853 7 11.5V6.5Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M11.5 19H11.0828C7.57267 19 4.57706 16.4623 4 13M11.5 19H11.9172C15.4273 19 18.4229 16.4623 19 13M11.5 19V22\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "moon-02": "<path d=\"M21.5 14.0784C20.3003 14.7189 18.9301 15.0821 17.4751 15.0821C12.7491 15.0821 8.91792 11.2509 8.91792 6.52485C8.91792 5.06986 9.28105 3.69968 9.92163 2.5C5.66765 3.49698 2.5 7.31513 2.5 11.8731C2.5 17.1899 6.8101 21.5 12.1269 21.5C16.6849 21.5 20.503 18.3324 21.5 14.0784Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "more-horizontal": "<path d=\"M6.00449 12.5V12M18.0045 12.5V12M12.0045 12.5V12M7.00449 12.5C7.00449 11.9477 6.55677 11.5 6.00449 11.5C5.4522 11.5 5.00449 11.9477 5.00449 12.5C5.00449 13.0523 5.4522 13.5 6.00449 13.5C6.55677 13.5 7.00449 13.0523 7.00449 12.5ZM19.0045 12.5C19.0045 11.9477 18.5568 11.5 18.0045 11.5C17.4522 11.5 17.0045 11.9477 17.0045 12.5C17.0045 13.0523 17.4522 13.5 18.0045 13.5C18.5568 13.5 19.0045 13.0523 19.0045 12.5ZM13.0045 12.5C13.0045 11.9477 12.5568 11.5 12.0045 11.5C11.4522 11.5 11.0045 11.9477 11.0045 12.5C11.0045 13.0523 11.4522 13.5 12.0045 13.5C12.5568 13.5 13.0045 13.0523 13.0045 12.5Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "notification-01": "<path d=\"M15.5 18C15.5 19.933 13.933 21.5 12 21.5C10.067 21.5 8.5 19.933 8.5 18\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M19.2311 18H4.76887C3.79195 18 3 17.208 3 16.2311C3 15.762 3.18636 15.3121 3.51809 14.9803L4.12132 14.3771C4.68393 13.8145 5 13.0514 5 12.2558V9.5C5 5.63401 8.13401 2.5 12 2.5C15.866 2.5 19 5.634 19 9.5V12.2558C19 13.0514 19.3161 13.8145 19.8787 14.3771L20.4819 14.9803C20.8136 15.3121 21 15.762 21 16.2311C21 17.208 20.208 18 19.2311 18Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "pin": "<path d=\"M3 21L8 16\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M13.2585 18.8714C9.51516 18.0215 5.97844 14.4848 5.12853 10.7415C4.99399 10.1489 4.92672 9.85266 5.12161 9.37197C5.3165 8.89129 5.55457 8.74255 6.03071 8.44509C7.10705 7.77265 8.27254 7.55888 9.48209 7.66586C11.1793 7.81598 12.0279 7.89104 12.4512 7.67048C12.8746 7.44991 13.1622 6.93417 13.7376 5.90269L14.4664 4.59604C14.9465 3.73528 15.1866 3.3049 15.7513 3.10202C16.316 2.89913 16.6558 3.02199 17.3355 3.26771C18.9249 3.84236 20.1576 5.07505 20.7323 6.66449C20.978 7.34417 21.1009 7.68401 20.898 8.2487C20.6951 8.8134 20.2647 9.05346 19.4039 9.53358L18.0672 10.2792C17.0376 10.8534 16.5229 11.1406 16.3024 11.568C16.0819 11.9955 16.162 12.8256 16.3221 14.4859C16.4399 15.7068 16.2369 16.88 15.5555 17.9697C15.2577 18.4458 15.1088 18.6839 14.6283 18.8786C14.1477 19.0733 13.8513 19.006 13.2585 18.8714Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "refresh-01": "<path d=\"M20.4879 15C19.2524 18.4956 15.9187 21 12 21C7.02943 21 3 16.9706 3 12C3 7.02943 7.02943 3 12 3C15.7292 3 18.9286 5.26806 20.2941 8.5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M15 9H18C19.4142 9 20.1213 9 20.5607 8.56066C21 8.12132 21 7.41421 21 6V3\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "search-01": "<path d=\"M17 17L21 21\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M19 11C19 6.58172 15.4183 3 11 3C6.58172 3 3 6.58172 3 11C3 15.4183 6.58172 19 11 19C15.4183 19 19 15.4183 19 11Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "security-check": "<path d=\"M18.7088 3.49534C16.8165 2.55382 14.5009 2 12 2C9.4991 2 7.1835 2.55382 5.29116 3.49534C4.36318 3.95706 3.89919 4.18792 3.4496 4.91378C3 5.63965 3 6.34248 3 7.74814V11.2371C3 16.9205 7.54236 20.0804 10.173 21.4338C10.9067 21.8113 11.2735 22 12 22C12.7265 22 13.0933 21.8113 13.8269 21.4338C16.4576 20.0804 21 16.9205 21 11.2371L21 7.74814C21 6.34249 21 5.63966 20.5504 4.91378C20.1008 4.18791 19.6368 3.95706 18.7088 3.49534Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M9 11.5C9 11.5 10.4079 11.7519 11 13.5C11 13.5 12.5 10.5 15 9.5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "sent": "<path d=\"M21.0477 3.05293C18.8697 0.707363 2.48648 6.4532 2.50001 8.551C2.51535 10.9299 8.89809 11.6617 10.6672 12.1581C11.7311 12.4565 12.016 12.7625 12.2613 13.8781C13.3723 18.9305 13.9301 21.4435 15.2014 21.4996C17.2278 21.5892 23.1733 5.342 21.0477 3.05293Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M11.4999 12.5L14.9999 9\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "settings-01": "<path d=\"M3.95631 10.5829L3.03254 9.07084C2.74505 8.60024 2.7389 8.00978 3.01652 7.5333L3.63533 6.47124C3.90953 6.00064 4.41721 5.71571 4.96162 5.7269L6.69131 5.76245C6.92616 5.76728 7.15379 5.68727 7.34333 5.54846C7.79531 5.21745 8.28334 4.93276 8.80042 4.70139C9.01191 4.60675 9.19222 4.45165 9.30469 4.24903L10.1203 2.77965C10.3847 2.30328 10.8865 2.00781 11.4312 2.00781H12.6937C13.2384 2.00781 13.7403 2.30329 14.0047 2.77966L14.8202 4.24902C14.9327 4.45165 15.113 4.60675 15.3245 4.70139C15.8416 4.93274 16.3296 5.2174 16.7815 5.54838C16.9711 5.68718 17.1987 5.76718 17.4336 5.76235L19.1634 5.72676C19.7078 5.71557 20.2155 6.00049 20.4897 6.47111L21.1085 7.53314C21.3862 8.00963 21.38 8.60009 21.0925 9.07068L20.1687 10.5828C20.0481 10.7803 20.002 11.0134 20.0235 11.2439C20.0707 11.7486 20.0707 12.267 20.0235 12.7717C20.002 13.0022 20.0481 13.2353 20.1687 13.4329L21.0924 14.9448C21.3799 15.4154 21.3861 16.0058 21.1084 16.4823L20.4896 17.5444C20.2154 18.015 19.7077 18.2999 19.1633 18.2887L17.4338 18.2531C17.1989 18.2483 16.9713 18.3283 16.7817 18.4671C16.3297 18.7982 15.8416 19.0829 15.3245 19.3142C15.113 19.4089 14.9327 19.564 14.8202 19.7666L14.0047 21.236C13.7403 21.7123 13.2384 22.0078 12.6937 22.0078H11.4312C10.8866 22.0078 10.3847 21.7123 10.1203 21.236L9.30468 19.7665C9.19222 19.5639 9.01191 19.4088 8.80042 19.3142C8.28329 19.0828 7.79519 18.798 7.34316 18.467C7.15362 18.3282 6.92597 18.2482 6.69111 18.253L4.96175 18.2886C4.41733 18.2998 3.90963 18.0148 3.63543 17.5442L3.01663 16.4822C2.739 16.0057 2.74515 15.4152 3.03264 14.9446L3.95631 13.4327C4.07699 13.2351 4.12309 13.002 4.10154 12.7715C4.05437 12.267 4.05438 11.7486 4.10154 11.244C4.12308 11.0135 4.07699 10.7805 3.95631 10.5829Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/><circle cx=\"12.0625\" cy=\"12.0078\" r=\"3.5\" stroke=\"currentColor\" stroke-width=\"1.5\"/>",
    "share-08": "<path d=\"M21 6.5C21 8.15685 19.6569 9.5 18 9.5C16.3431 9.5 15 8.15685 15 6.5C15 4.84315 16.3431 3.5 18 3.5C19.6569 3.5 21 4.84315 21 6.5Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M9 12C9 13.6569 7.65685 15 6 15C4.34315 15 3 13.6569 3 12C3 10.3431 4.34315 9 6 9C7.65685 9 9 10.3431 9 12Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M21 17.5C21 19.1569 19.6569 20.5 18 20.5C16.3431 20.5 15 19.1569 15 17.5C15 15.8431 16.3431 14.5 18 14.5C19.6569 14.5 21 15.8431 21 17.5Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M8.72852 10.7495L15.2285 7.75M8.72852 13.25L15.2285 16.2495\" stroke=\"currentColor\" stroke-width=\"1.5\"/>",
    "sorting-01": "<path d=\"M11.0001 8L19.0001 8.00006\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M11.0001 12H16.0001\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M11.0001 16H14.0001\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M11.0001 4H21.0001\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M5.5 21V3M5.5 21C4.79977 21 3.49153 19.0057 3 18.5M5.5 21C6.20023 21 7.50847 19.0057 8 18.5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "square-lock-02": "<path d=\"M12 14.5V17.5M13 14.5C13 15.0523 12.5523 15.5 12 15.5C11.4477 15.5 11 15.0523 11 14.5C11 13.9477 11.4477 13.5 12 13.5C12.5523 13.5 13 13.9477 13 14.5Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M16.5 9V6.5C16.5 4.01472 14.4853 2 12 2C9.51471 2 7.49999 4.01472 7.49999 6.5V9\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M4.2678 18.8447C4.49268 20.515 5.87612 21.8235 7.55965 21.9009C8.97627 21.966 10.4153 22 12 22C13.5847 22 15.0237 21.966 16.4403 21.9009C18.1239 21.8235 19.5073 20.515 19.7322 18.8447C19.8789 17.7547 20 16.6376 20 15.5C20 14.3624 19.8789 13.2453 19.7322 12.1553C19.5073 10.485 18.1239 9.17649 16.4403 9.09909C15.0237 9.03397 13.5847 9 12 9C10.4153 9 8.97627 9.03397 7.55965 9.09909C5.87612 9.17649 4.49268 10.485 4.2678 12.1553C4.12104 13.2453 3.99999 14.3624 3.99999 15.5C3.99999 16.6376 4.12104 17.7547 4.2678 18.8447Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "square-unlock-02": "<path d=\"M12 14.5V17.5M13 14.5C13 15.0523 12.5523 15.5 12 15.5C11.4477 15.5 11 15.0523 11 14.5C11 13.9477 11.4477 13.5 12 13.5C12.5523 13.5 13 13.9477 13 14.5Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M7.5 9V6.5C7.5 4.01472 9.51472 2 12 2C13.9593 2 15.8664 3.25221 16.5 5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M4.26781 18.8447C4.49269 20.515 5.87613 21.8235 7.55966 21.9009C8.97627 21.966 10.4153 22 12 22C13.5847 22 15.0237 21.966 16.4403 21.9009C18.1239 21.8235 19.5073 20.515 19.7322 18.8447C19.879 17.7547 20 16.6376 20 15.5C20 14.3624 19.879 13.2453 19.7322 12.1553C19.5073 10.485 18.1239 9.17649 16.4403 9.09909C15.0237 9.03397 13.5847 9 12 9C10.4153 9 8.97627 9.03397 7.55966 9.09909C5.87613 9.17649 4.49269 10.485 4.26781 12.1553C4.12104 13.2453 4 14.3624 4 15.5C4 16.6376 4.12104 17.7547 4.26781 18.8447Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "star": "<path d=\"M12.7972 2.90494C13.2554 3.57043 13.9479 4.70769 14.6514 6.04507C15.1942 7.07701 15.4657 7.59298 15.8551 7.86959C16.2444 8.14621 16.812 8.2313 17.9472 8.40149C19.5204 8.63736 20.6806 8.89214 21.3467 9.05516C21.735 9.15017 21.9976 9.50036 21.9976 9.9001C21.9976 10.1262 21.9127 10.344 21.7606 10.5113C21.0637 11.2777 20.3487 12.0836 19.4701 12.961C18.605 13.8249 18.1724 14.2569 18.0253 14.7261C17.8781 15.1954 17.9834 15.7792 18.1939 16.9469C18.3735 17.9433 18.5569 19.1306 18.6921 20.4219C18.7528 21.0024 18.2921 21.5 17.7085 21.5C17.6522 21.5 17.5967 21.4962 17.542 21.4824C17.0502 21.3578 15.919 20.7845 14.1246 19.7243C13.0722 19.1025 12.5461 18.7917 11.9993 18.7917C11.4526 18.7917 10.9265 19.1026 9.87427 19.7244C8.08025 20.7845 6.94977 21.3578 6.45797 21.4824C6.40334 21.4962 6.34784 21.5 6.29148 21.5C5.70788 21.5 5.24716 21.0024 5.30793 20.4219C5.44314 19.1306 5.6265 17.9433 5.80612 16.9469C6.01661 15.7792 6.12186 15.1954 5.97471 14.7261C5.82756 14.2569 5.395 13.8249 4.52987 12.961C3.65132 12.0836 2.93633 11.2777 2.23944 10.5113C2.08729 10.344 2.00244 10.1262 2.00244 9.9001C2.00244 9.50036 2.265 9.15017 2.65328 9.05516C3.31945 8.89214 4.4796 8.63736 6.05284 8.40149C7.18801 8.2313 7.75559 8.14621 8.14498 7.86958C8.53437 7.59295 8.80577 7.07698 9.34859 6.04505C10.0521 4.70768 10.7445 3.57044 11.2026 2.90495C11.3825 2.64364 11.6827 2.5 11.9999 2.5C12.3171 2.5 12.6173 2.64364 12.7972 2.90494Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "stop": "<path d=\"M4 12C4 8.72077 4 7.08116 4.81382 5.91891C5.1149 5.48891 5.48891 5.1149 5.91891 4.81382C7.08116 4 8.72077 4 12 4C15.2792 4 16.9188 4 18.0811 4.81382C18.5111 5.1149 18.8851 5.48891 19.1862 5.91891C20 7.08116 20 8.72077 20 12C20 15.2792 20 16.9188 19.1862 18.0811C18.8851 18.5111 18.5111 18.8851 18.0811 19.1862C16.9188 20 15.2792 20 12 20C8.72077 20 7.08116 20 5.91891 19.1862C5.48891 18.8851 5.1149 18.5111 4.81382 18.0811C4 16.9188 4 15.2792 4 12Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/>",
    "sun-03": "<path d=\"M17 12C17 14.7614 14.7614 17 12 17C9.23858 17 7 14.7614 7 12C7 9.23858 9.23858 7 12 7C14.7614 7 17 9.23858 17 12Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M12 2V3.5M12 20.5V22M19.0708 19.0713L18.0101 18.0106M5.98926 5.98926L4.9286 4.9286M22 12H20.5M3.5 12H2M19.0713 4.92871L18.0106 5.98937M5.98975 18.0107L4.92909 19.0714\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/>",
    "table": "<path d=\"M3.89124 20.1088C2.5 18.7175 2.5 16.4783 2.5 12C2.5 7.52166 2.5 5.28249 3.89124 3.89124C5.28249 2.5 7.52166 2.5 12 2.5C16.4783 2.5 18.7175 2.5 20.1088 3.89124C21.5 5.28249 21.5 7.52166 21.5 12C21.5 16.4783 21.5 18.7175 20.1088 20.1088C18.7175 21.5 16.4783 21.5 12 21.5C7.52166 21.5 5.28249 21.5 3.89124 20.1088Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M2.5 9L21.5 9\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M2.5 13L21.5 13\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M2.5 17L21.5 17\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M12 21.5L12 9\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/>",
    "table-01": "<path d=\"M20 10C20 10 22.375 11.8222 21.375 14.6667C20.375 17.5111 21.375 19.4074 22 20M20 10H4M20 10V4M4 10C4 10 1.625 11.8222 2.625 14.6667C3.625 17.5111 2.625 19.4074 2 20M4 10V4M22 4H20.75H20M2 4H3.25H4M4 4H20\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M11 7H13\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "tag-01": "<path d=\"M8 2H9.01472C10.241 2 10.8541 2 11.4054 2.22836C11.9567 2.45672 12.3903 2.89027 13.2574 3.75736L21.1262 11.6263C21.6841 12.1867 21.9982 12.9449 22 13.7357L22 13.75L22 13.7643C21.9982 14.5551 21.6841 15.3133 21.1262 15.8737L15.8737 21.1262C15.3133 21.6841 14.5551 21.9982 13.7643 22L13.75 22L13.7357 22C12.9449 21.9982 12.1867 21.6841 11.6263 21.1262L3.75736 13.2574C2.89027 12.3903 2.45672 11.9567 2.22836 11.4054C2 10.8541 2 10.241 2 9.01472V8C2 5.17157 2 3.75736 2.87868 2.87868C3.75736 2 5.17157 2 8 2Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M7.5 7.25V7.5M8 7.5C8 7.77614 7.77614 8 7.5 8C7.22386 8 7 7.77614 7 7.5C7 7.22386 7.22386 7 7.5 7C7.77614 7 8 7.22386 8 7.5Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "text-strikethrough": "<path d=\"M4 12H20\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M17.5 7.66667C17.5 5.08934 15.0376 3 12 3C8.96243 3 6.5 5.08934 6.5 7.66667C6.5 8.15279 6.55336 8.59783 6.6668 9M6 16.3333C6 18.9107 8.68629 21 12 21C15.3137 21 18 19.6667 18 16.3333C18 13.9404 16.9693 12.5782 14.9079 12\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/>",
    "tick-double-02": "<path d=\"M2.5 13.8333L6 17.5L7.02402 16.4272M16.5 6.5L10.437 12.8517\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M7.5 13.8333L11 17.5L21.5 6.5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "tick-02": "<path d=\"M5 14L8.5 17.5L19 6.5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "underline": "<path d=\"M5.5 3V11.5C5.5 15.0899 8.41015 18 12 18C15.5899 18 18.5 15.0899 18.5 11.5V3\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M3 21H21\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "user": "<path d=\"M20 21.0001C19.713 17.269 16.7289 14.3151 12.995 14.0662L12 13.9999C11.6446 14.0096 11.3134 14.0225 11.0008 14.0378C7.3 14.2192 4.28417 17.3057 4 21.0001\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><circle cx=\"12\" cy=\"6.99988\" r=\"4\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "user-add-01": "<path d=\"M3 20.5002C3.28417 16.8058 6.3 13.7193 10.0008 13.5379C10.3134 13.5226 10.6446 13.5097 11 13.5L11.995 13.5663C12.6939 13.6129 13.3665 13.7543 14 13.9777\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M18 15.5V21.5M21 18.5L15 18.5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><circle cx=\"11\" cy=\"6.5\" r=\"4\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "volume-high": "<path d=\"M14 14.8135V9.18646C14 6.04126 14 4.46866 13.0747 4.0773C12.1494 3.68593 11.0603 4.79793 8.88232 7.02192C7.75439 8.17365 7.11085 8.42869 5.50604 8.42869C4.10257 8.42869 3.40084 8.42869 2.89675 8.77262C1.85035 9.48655 2.00852 10.882 2.00852 12C2.00852 13.118 1.85035 14.5134 2.89675 15.2274C3.40084 15.5713 4.10257 15.5713 5.50604 15.5713C7.11085 15.5713 7.75439 15.8264 8.88232 16.9781C11.0603 19.2021 12.1494 20.3141 13.0747 19.9227C14 19.5313 14 17.9587 14 14.8135Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M17 9C17.6254 9.81968 18 10.8634 18 12C18 13.1366 17.6254 14.1803 17 15\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M20 7C21.2508 8.36613 22 10.1057 22 12C22 13.8943 21.2508 15.6339 20 17\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>",
    "wrench-01": "<path d=\"M3.74416 16.1113L8.66248 12.5982C9.18807 12.2228 9.5 11.6167 9.5 10.9708V7.5C9.5 4.73858 11.7386 2.5 14.5 2.5H18L14.9811 6.81268C14.7029 7.2102 14.7501 7.75013 15.0932 8.09325L15.9068 8.90675C16.2499 9.24987 16.7898 9.29714 17.1873 9.01888L21.5 6V9.5C21.5 12.2614 19.2614 14.5 16.5 14.5H13.0292C12.3833 14.5 11.7772 14.8119 11.4018 15.3375L7.88869 20.2558C7.33099 21.0366 6.43055 21.5 5.47105 21.5C3.83018 21.5 2.5 20.1698 2.5 18.529C2.5 17.5695 2.96338 16.669 3.74416 16.1113Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/>"
  };
  function svg(name, cls) {
    if (!P[name]) throw new Error('Unknown Huge Icon: ' + name);
    return '<svg' + (cls ? ' class="' + cls + '"' : '') + ' viewBox="0 0 24 24" fill="none" aria-hidden="true" data-icon="' + name + '">' + P[name] + '</svg>';
  }
  window.PanaIcons = { paths: P, names: Object.keys(P), svg: svg };
})();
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
/* components/tooltip/tooltip.js */
/*
 * Tooltip behavior. Needs tooltip.css.
 *
 *   PanaTooltip.init(root)                 attach to every [data-pana-tooltip] under root
 *   PanaTooltip.attach(trigger, text, opts) -> {show, hide, setText, isOpen, el}
 *     opts: {placement: 'above'|'below'|'start'|'end', delay: 200, hideDelay: 100}
 *
 * Behavior:
 *  - shows after 200ms of hover; a 100ms grace lets the pointer move onto the hint;
 *  - keyboard focus (:focus-visible) shows it at once;
 *  - pressing the trigger, Escape, or scrolling hides it;
 *  - on touch, a tap toggles it on triggers that do nothing else (an info icon);
 *  - it sits 4px from the trigger, flips to the other side when there is no
 *    room, and stays 8px inside the viewport.
 */
(function () {
  'use strict';

  var SHOW_DELAY = 200;
  var HIDE_DELAY = 100;
  var GAP = 4;
  var EDGE = 8;
  var uid = 0;
  var open = [];

  function isInteractive(node) {
    return node.matches('button, a[href], input, select, textarea, [role=button], [role=combobox], [tabindex]:not([tabindex="-1"])') &&
      !node.hasAttribute('data-pana-tooltip-focus');
  }

  function isShown(pop) {
    try { return pop.matches(':popover-open'); } catch (e) { return pop.hasAttribute('data-open'); }
  }

  // Place the hint next to the trigger, flipping sides when it does not fit.
  // Pill on one line, softer card radius once the text wraps.
  function markLines(pop) {
    pop.removeAttribute('data-multiline');
    var label = pop.firstElementChild || pop;
    var lh = parseFloat(getComputedStyle(label).lineHeight) || 20;
    if (label.getBoundingClientRect().height > lh * 1.5) pop.setAttribute('data-multiline', '');
  }

  function place(pop, trigger, placement) {
    markLines(pop);
    var t = trigger.getBoundingClientRect();
    var p = {width: pop.offsetWidth, height: pop.offsetHeight}; // unscaled by the enter animation
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var side = placement;
    var x, y;

    if (side === 'above' && t.top - GAP - p.height < EDGE) side = 'below';
    else if (side === 'below' && t.bottom + GAP + p.height > vh - EDGE && t.top - GAP - p.height >= EDGE) side = 'above';
    else if (side === 'start' && t.left - GAP - p.width < EDGE) side = 'end';
    else if (side === 'end' && t.right + GAP + p.width > vw - EDGE) side = 'start';

    if (side === 'above' || side === 'below') {
      x = t.left + t.width / 2 - p.width / 2;
      y = side === 'above' ? t.top - GAP - p.height : t.bottom + GAP;
    } else {
      x = side === 'start' ? t.left - GAP - p.width : t.right + GAP;
      y = t.top + t.height / 2 - p.height / 2;
    }
    x = Math.max(EDGE, Math.min(x, vw - p.width - EDGE));
    y = Math.max(EDGE, Math.min(y, vh - p.height - EDGE));

    pop.setAttribute('data-placement', side);
    pop.style.left = x + 'px';
    pop.style.top = y + 'px';
  }

  function attach(trigger, text, opts) {
    if (!trigger) return null;
    if (trigger._panaTooltip) return trigger._panaTooltip;
    opts = opts || {};
    var placement = opts.placement || trigger.getAttribute('data-placement') || 'above';
    var delay = opts.delay != null ? opts.delay : SHOW_DELAY;
    var hideDelay = opts.hideDelay > 0 ? opts.hideDelay : HIDE_DELAY;

    var id = 'pana-tooltip-' + (++uid);
    var pop = document.createElement('div');
    pop.className = 'pana-tooltip';
    pop.id = id;
    pop.setAttribute('role', 'tooltip');
    pop.setAttribute('popover', 'manual');
    pop.setAttribute('data-placement', placement);
    var label = document.createElement('span');
    label.className = 'pana-tooltip__text';
    label.textContent = text;
    pop.appendChild(label);
    document.body.appendChild(pop);

    // A trigger that is not focusable (an info icon) gets a tab stop and a name.
    if (!isInteractive(trigger)) {
      trigger.setAttribute('tabindex', '0');
      trigger.setAttribute('data-pana-tooltip-focus', '');
      if (!trigger.getAttribute('role')) trigger.setAttribute('role', 'img');
      if (!trigger.getAttribute('aria-label')) trigger.setAttribute('aria-label', text);
    }
    // Describe the trigger, unless its label already says the same thing.
    if (trigger.getAttribute('aria-label') !== text || !trigger.matches('button')) {
      var describedBy = trigger.getAttribute('aria-describedby');
      trigger.setAttribute('aria-describedby', (describedBy ? describedBy + ' ' : '') + id);
    }

    var showTimer = 0;
    var hideTimer = 0;
    var touch = false;
    var tapOpen = false;

    function clearTimers() {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      showTimer = hideTimer = 0;
    }
    function show() {
      clearTimers();
      if (isShown(pop)) return;
      pop.showPopover();
      pop.setAttribute('data-open', '');
      place(pop, trigger, placement);
      if (open.indexOf(api) < 0) open.push(api);
    }
    function hide() {
      clearTimers();
      tapOpen = false;
      if (isShown(pop)) { try { pop.hidePopover(); } catch (e) {} }
      pop.removeAttribute('data-open');
      var i = open.indexOf(api);
      if (i >= 0) open.splice(i, 1);
    }
    function showSoon() { clearTimers(); showTimer = setTimeout(show, delay); }
    function hideSoon() { clearTimers(); hideTimer = setTimeout(hide, hideDelay); }

    trigger.addEventListener('pointerenter', function (e) {
      touch = e.pointerType === 'touch';
      if (!touch) showSoon();
    });
    trigger.addEventListener('pointerleave', function (e) {
      if (e.pointerType === 'touch') return;
      if (e.relatedTarget && pop.contains(e.relatedTarget)) return;
      hideSoon();
    });
    pop.addEventListener('pointerenter', function () { clearTimeout(hideTimer); });
    pop.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'touch') hideSoon(); });

    trigger.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch') {
        touch = true;
        if (trigger.hasAttribute('data-pana-tooltip-focus')) {
          e.preventDefault();
          if (isShown(pop)) hide(); else { show(); tapOpen = true; }
        }
        return;
      }
      hide();
    });
    trigger.addEventListener('focusin', function () {
      var focusVisible = false;
      try { focusVisible = trigger.matches(':focus-visible'); } catch (e) {}
      if (focusVisible && !touch) show();
    });
    trigger.addEventListener('focusout', function (e) {
      if (!tapOpen && !(e.relatedTarget && pop.contains(e.relatedTarget))) hideSoon();
    });

    var api = {
      el: pop,
      trigger: trigger,
      show: show,
      hide: hide,
      isOpen: function () { return isShown(pop); },
      setText: function (t) { label.textContent = t; },
      tapOutside: function (target) {
        if (tapOpen && !trigger.contains(target) && !pop.contains(target)) hide();
      }
    };
    trigger._panaTooltip = api;
    return api;
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && open.length) {
      open[open.length - 1].hide();
      e.stopPropagation();
    }
  }, true);
  document.addEventListener('pointerdown', function (e) {
    open.slice().forEach(function (t) { t.tapOutside(e.target); });
  }, true);
  window.addEventListener('scroll', function (e) {
    open.slice().forEach(function (t) { if (!t.el.contains(e.target)) t.hide(); });
  }, true);

  function init(root) {
    (root || document).querySelectorAll('[data-pana-tooltip]').forEach(function (t) {
      attach(t, t.getAttribute('data-pana-tooltip'));
    });
  }

  window.PanaTooltip = {attach: attach, init: init};
})();
/* components/infotip/infotip.js */
/*
 * InfoTip: hover and keyboard focus preview the help (via PanaTooltip); a click,
 * Enter or Space pins it open until Escape, a second press, a press outside, or
 * focus leaving. The press stops at the button so a surrounding label/row is not
 * toggled. PanaInfoTip.init(root) wires every .pana-infotip[data-pana-infotip].
 */
(function () {
  function wire(btn) {
    if (btn._panaInfoTip) return;
    var pinned = false, api;
    function unpin() { pinned = false; btn.setAttribute('aria-expanded', 'false'); }
    // Registered before PanaTooltip.attach so they can veto its auto-hide while pinned.
    btn.addEventListener('pointerleave', function (e) { if (pinned) e.stopImmediatePropagation(); });
    btn.addEventListener('focusout', function (e) {
      if (pinned && !(e.relatedTarget && api.el.contains(e.relatedTarget))) { unpin(); api.hide(); }
      if (pinned) e.stopImmediatePropagation();
    });
    btn.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'touch') e.stopImmediatePropagation(); });
    btn.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (pinned) { unpin(); api.hide(); } else { pinned = true; btn.setAttribute('aria-expanded', 'true'); api.show(); }
    });
    api = window.PanaTooltip.attach(btn, btn.getAttribute('data-pana-infotip'), { placement: btn.getAttribute('data-placement') || 'above' });
    btn.setAttribute('aria-expanded', 'false');
    document.addEventListener('pointerdown', function (e) { if (pinned && !btn.contains(e.target) && !api.el.contains(e.target)) { unpin(); api.hide(); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && pinned) { unpin(); api.hide(); } }, true);
    btn._panaInfoTip = api;
  }
  window.PanaInfoTip = { init: function (root) { (root || document).querySelectorAll('.pana-infotip[data-pana-infotip]').forEach(wire); }, wire: wire };
})();
/* components/dialog/dialog.js */
/*
 * Dialog behaviour. Native <dialog> with showModal():
 *  - [data-dialog-open="id"] opens it; [data-dialog-close] inside closes;
 *  - Escape closes (native); a click on the scrim closes unless data-purpose="form";
 *  - focus goes to [autofocus], else the dialog itself (no ring on the close X); returns to the opener.
 *    For direct showModal() callers, put `autofocus` on the <dialog> so the X is never auto-focused;
 *  - fires "pana-open-change" on the dialog with {detail: {open}}.
 * PanaDialog.open(el) / PanaDialog.close(el) for scripts.
 */
(function () {
  'use strict';
  function open(d, opener) {
    if (d.open) return;
    d._opener = opener || document.activeElement;
    d.showModal();
    var f = d.querySelector('[autofocus]') || d;
    if (f === d && !d.hasAttribute('tabindex')) d.setAttribute('tabindex', '-1');
    f.focus({ preventScroll: true });
    d.dispatchEvent(new CustomEvent('pana-open-change', { bubbles: true, detail: { open: true } }));
  }
  function close(d) { if (d.open) d.close(); }
  document.addEventListener('click', function (e) {
    var o = e.target.closest('[data-dialog-open]');
    if (o) { var d = document.getElementById(o.dataset.dialogOpen); if (d) open(d, o); return; }
    var c = e.target.closest('[data-dialog-close]');
    if (c) { var dc = c.closest('dialog'); if (dc) close(dc); return; }
    if (e.target.tagName === 'DIALOG' && e.target.classList.contains('pana-dialog') && !e.target.classList.contains('pana-dialog--alert') && e.target.dataset.purpose !== 'form') {
      var r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close(e.target);
    }
  });
  document.addEventListener('close', function (e) {
    var d = e.target;
    if (!d.classList || !d.classList.contains('pana-dialog')) return;
    if (document.documentElement.getAttribute('data-pana-input') === 'touch') { var ae = document.activeElement; if (ae && ae !== document.body && ae.blur) ae.blur(); } else if (d._opener && d._opener.focus) d._opener.focus();
    d.dispatchEvent(new CustomEvent('pana-open-change', { bubbles: true, detail: { open: false } }));
  }, true);
  window.PanaDialog = { open: open, close: close };
})();
/* components/bottomsheet/bottomsheet.js */
/*
 * BottomSheet behaviour.
 *  - [data-sheet-open="id"] opens (showModal, or show() with data-scrim="false");
 *    [data-sheet-close] inside closes; Escape closes;
 *  - a tap on the scrim closes unless data-purpose="form";
 *  - modal sheets lock page scroll (iOS-safe) and restore it on close;
 *  - drag down from the grab bar or anywhere on the panel (the body only once
 *    its content is scrolled to the top): follows the finger, and on release
 *    closes when pulled past a quarter of the sheet (or flicked down), snaps
 *    to the nearest of data-snap points, else springs back. Inputs and
 *    [data-sheet-nodrag] never start a drag. Escape is the keyboard path;
 *  - the exit plays before the dialog closes; focus returns to the opener.
 * PanaSheet.open(el) / PanaSheet.close(el). Fires "pana-open-change".
 */
(function () {
  'use strict';
  var EXIT = 410;
  // Scroll lock for modal sheets: the page behind does not scroll or move,
  // including iOS Safari/WKWebView (body pinned with position:fixed, the
  // scroll offset restored on close). Counted, so stacked sheets nest.
  var locks = 0, saved = null;
  function lock() {
    if (locks++) return;
    var de = document.documentElement, b = document.body, y = window.scrollY, x = window.scrollX;
    saved = { y: y, x: x, html: de.getAttribute('style'), body: b.getAttribute('style') };
    var sw = window.innerWidth - de.clientWidth;
    de.style.overflow = 'hidden'; de.style.overscrollBehavior = 'none';
    b.style.overflow = 'hidden'; b.style.overscrollBehavior = 'none';
    b.style.position = 'fixed'; b.style.top = -y + 'px'; b.style.left = -x + 'px'; b.style.right = '0'; b.style.width = '100%';
    if (sw > 0) b.style.paddingRight = sw + 'px';
    de.setAttribute('data-pana-scroll-lock', '');
  }
  function unlock() {
    if (!locks || --locks) return;
    var de = document.documentElement, b = document.body, sv = saved; saved = null;
    if (sv.html == null) de.removeAttribute('style'); else de.setAttribute('style', sv.html);
    if (sv.body == null) b.removeAttribute('style'); else b.setAttribute('style', sv.body);
    de.removeAttribute('data-pana-scroll-lock');
    var sb = de.style.scrollBehavior; de.style.scrollBehavior = 'auto';
    window.scrollTo(sv.x, sv.y);
    de.style.scrollBehavior = sb;
  }
  var compact = matchMedia('(max-width: 480px)');
  var desktopDialogs = new WeakSet();

  function openDesktop(s, opener) {
    var panel = s.querySelector('.pana-bottom-sheet__panel');
    var body = panel && panel.querySelector('.pana-bottom-sheet__body');
    if (!body) return false;
    var header = panel.querySelector('.pana-bottom-sheet__header');
    var title = header && header.querySelector('.pana-bottom-sheet__title');
    var button = header && header.querySelector('.pana-bottom-sheet__close');
    var restore = [];

    function changeClasses(el, from, to) {
      var original = el.className;
      el.classList.remove.apply(el.classList, from);
      if (to) el.classList.add(to);
      restore.push(function () { el.className = original; });
    }
    function wrap(el, className) {
      var wrapper = document.createElement('div');
      wrapper.className = className;
      el.replaceWith(wrapper);
      wrapper.appendChild(el);
      restore.push(function () { wrapper.replaceWith(el); });
    }
    function move(el) {
      var placeholder = document.createComment('sheet slot');
      el.replaceWith(placeholder);
      s.appendChild(el);
      restore.push(function () { placeholder.replaceWith(el); });
    }

    changeClasses(s, ['pana-bottom-sheet'], 'pana-dialog');
    if (header) {
      changeClasses(header, ['pana-bottom-sheet__header'], 'pana-dialog__header');
      if (title) {
        changeClasses(title, ['pana-bottom-sheet__title'], 'pana-dialog__title');
        wrap(title, 'pana-dialog__titles');
      }
      if (button) {
        changeClasses(button, ['pana-bottom-sheet__close', 'pana-icon-button--round']);
        wrap(button, 'pana-dialog__actions');
      }
      move(header);
    }
    changeClasses(body, ['pana-bottom-sheet__body'], 'pana-dialog__content');
    move(body);
    panel.remove();
    desktopDialogs.add(s);
    s.addEventListener('pana-open-change', function onClose(event) {
      if (event.target !== s || event.detail.open !== false) return;
      s.removeEventListener('pana-open-change', onClose);
      restore.reverse().forEach(function (reset) { reset(); });
      s.prepend(panel);
      desktopDialogs.delete(s);
    }, true);
    PanaDialog.open(s, opener);
    return true;
  }

  function updateSidePanel(s) {
    s.toggleAttribute('data-sheet-side', s.dataset.scrim === 'false' && !compact.matches);
  }
  compact.addEventListener('change', function () {
    document.querySelectorAll('.pana-bottom-sheet[open][data-scrim="false"]').forEach(updateSidePanel);
  });

  function desktopPopover(s) {
    return s.getAttribute('data-desktop') === 'popover' && matchMedia('(hover: hover) and (pointer: fine)').matches;
  }
  function placePopover(s, opener, settled) {
    if (!desktopPopover(s) || !opener || !opener.getBoundingClientRect) return;
    var p = s.querySelector('.pana-bottom-sheet__panel');
    var r = opener.getBoundingClientRect();
    var h = settled && p ? p.offsetHeight : 240;
    var w = settled && p ? p.offsetWidth : 280;
    var top = innerHeight - r.bottom >= h + 12 ? r.bottom + 4 : Math.max(8, r.top - h - 4);
    s.style.setProperty('--_pop-top', Math.round(top) + 'px');
    s.style.setProperty('--_pop-left', Math.round(Math.max(8, Math.min(r.right - w, innerWidth - w - 8))) + 'px');
  }
  function watchPopover(s, p) {
    if (s._popoverRO) { s._popoverRO.disconnect(); s._popoverRO = null; }
    if (!desktopPopover(s) || !p || typeof ResizeObserver === 'undefined') return;
    s._popoverRO = new ResizeObserver(function () { placePopover(s, s._opener, true); });
    s._popoverRO.observe(p);
  }
  function unwatchPopover(s) {
    if (s._popoverRO) { s._popoverRO.disconnect(); s._popoverRO = null; }
  }
  function open(s, opener) {
    if (s.open || desktopDialogs.has(s)) return;
    if (!desktopPopover(s) && !compact.matches && s.dataset.scrim !== 'false' && window.PanaDialog && openDesktop(s, opener)) return;
    updateSidePanel(s);
    s._opener = opener || document.activeElement;
    s.removeAttribute('data-closing');
    s.style.removeProperty('--_drag');
    var p = s.querySelector('.pana-bottom-sheet__panel'); if (p) p.style.removeProperty('--_drag');
    placePopover(s, s._opener, false);
    if (s.dataset.scrim === 'false') s.show(); else { s.showModal(); if (!desktopPopover(s)) lock(); }
    if (desktopPopover(s)) {
      watchPopover(s, p);
      requestAnimationFrame(function () { requestAnimationFrame(function () { placePopover(s, s._opener, true); }); });
    }
    var b = s.querySelector('.pana-bottom-sheet__body');
    var f = s.querySelector('[autofocus]');
    if (f) f.focus(); else if (b) { b.tabIndex = -1; b.focus({ preventScroll: true }); }
    s.dispatchEvent(new CustomEvent('pana-open-change', { bubbles: true, detail: { open: true } }));
  }
  function close(s) {
    if (desktopDialogs.has(s)) { PanaDialog.close(s); return; }
    if (!s.open || s.hasAttribute('data-closing')) return;
    s.setAttribute('data-closing', '');
    var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(function () {
      var modal = s.dataset.scrim !== 'false';
      s.close();
      if (modal && !desktopPopover(s)) unlock();
      s.removeAttribute('data-closing');
      var p = s.querySelector('.pana-bottom-sheet__panel'); if (p) p.style.removeProperty('--_drag');
      unwatchPopover(s);
      if (document.documentElement.getAttribute('data-pana-input') === 'touch') { var ae = document.activeElement; if (ae && ae !== document.body && ae.blur) ae.blur(); } else if (s._opener && s._opener.focus) s._opener.focus();
      s.dispatchEvent(new CustomEvent('pana-open-change', { bubbles: true, detail: { open: false } }));
    }, reduce ? 10 : EXIT);
  }
  document.addEventListener('click', function (e) {
    var o = e.target.closest('[data-sheet-open]');
    if (o) { var s = document.getElementById(o.dataset.sheetOpen); if (s) open(s, o); return; }
    var c = e.target.closest('[data-sheet-close]');
    if (c) { var sc = c.closest('dialog'); if (sc && (desktopDialogs.has(sc) || sc.classList.contains('pana-bottom-sheet'))) close(sc); return; }
    if (e.target.classList && e.target.classList.contains('pana-bottom-sheet') && e.target.dataset.purpose !== 'form') close(e.target);
  });
  document.addEventListener('cancel', function (e) {
    if (e.target.classList && e.target.classList.contains('pana-bottom-sheet')) { e.preventDefault(); close(e.target); }
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var s = document.querySelector('.pana-bottom-sheet[open][data-scrim="false"]');
    if (s && s.contains(document.activeElement)) close(s);
  });
  // Swipe down to dismiss, from the grab bar or anywhere on the panel.
  // Touch uses touch events (so we can claim the gesture from native scroll);
  // mouse/pen use pointer events. On the body the sheet only moves once its
  // content is scrolled to the top, as on iOS: scroll first, then drag.
  var drag = null;
  function scroller(t, panel) {
    var b = t.closest && t.closest('.pana-bottom-sheet__body');
    return b && panel.contains(b) ? b : null;
  }
  function begin(t, y) {
    var p = t.closest && t.closest('.pana-bottom-sheet__panel'); if (!p) return;
    var s = p.closest('.pana-bottom-sheet'); if (!s || !s.open || s.hasAttribute('data-closing') || s.hasAttribute('data-sheet-side')) return;
    if (t.closest('input,textarea,select,[contenteditable],input[type=range],[data-sheet-nodrag]')) return;
    drag = { s: s, p: p, body: scroller(t, p), handle: !!t.closest('.pana-bottom-sheet__handle'),
      start: y, last: y, t0: performance.now(), on: false, moved: false,
      H: p.getBoundingClientRect().height - 48, form: s.dataset.purpose === 'form',
      base: parseFloat(p.style.getPropertyValue('--_drag')) || 0 };
  }
  function moveTo(y) {
    var d = drag; if (!d) return false;
    if (!d.on) {
      var dy0 = y - d.start;
      if (d.handle) { if (Math.abs(dy0) < 2) return false; }
      else {
        if (Math.abs(dy0) < 6) return false;
        // content scrolled, or dragging up: let it scroll; re-anchor so the
        // sheet takes over as soon as the content reaches the top
        if (dy0 < 0 || (d.body && d.body.scrollTop > 0)) { d.start = y; d.t0 = performance.now(); return false; }
      }
      d.on = true; d.moved = true; d.start = y; d.t0 = performance.now();
      d.s.setAttribute('data-dragging', '');
    }
    d.last = y;
    var dy = d.base + y - d.start;
    if (dy < 0) dy = dy / 4;            // rubber band above the top
    if (d.form && dy > 0) dy = Math.min(dy, 24) * 0.5;
    d.p.style.setProperty('--_drag', dy + 'px');
    return true;
  }
  function end() {
    var d = drag; drag = null; if (!d || !d.on) return;
    var s = d.s, p = d.p, base = d.base, H = d.H;
    s.removeAttribute('data-dragging');
    var dy = base + d.last - d.start, v = (d.last - d.start) / Math.max(1, performance.now() - d.t0);
    if (!d.form && (dy > H / 4 || v > 0.5)) {
      var snaps = (s.dataset.snap || '').split(',').filter(Boolean).map(function (x) {
        x = x.trim(); return H - (x.slice(-1) === '%' ? H * parseFloat(x) / 100 : parseFloat(x));
      });
      var smaller = snaps.filter(function (o) { return o > base + 1; }).sort(function (a, b) { return a - b; });
      if (smaller.length && dy < H - 48) { var near = smaller.reduce(function (a, o) { return Math.abs(o - dy) < Math.abs(a - dy) ? o : a; }); p.style.setProperty('--_drag', near + 'px'); return; }
      p.style.removeProperty('--_drag');
      close(s);
      return;
    }
    if (dy < base && base > 0) { p.style.setProperty('--_drag', '0px'); return; }
    p.style.setProperty('--_drag', base + 'px');
  }
  document.addEventListener('touchstart', function (e) {
    if (e.touches.length === 1) begin(e.target, e.touches[0].clientY); else { end(); drag = null; }
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (drag && e.touches.length === 1 && moveTo(e.touches[0].clientY)) { e.preventDefault(); return; }
    // Scroll lock: inside an open modal sheet only the sheet body may scroll,
    // and never past its ends (no chaining or rubber-banding the page on iOS).
    var s = document.querySelector('.pana-bottom-sheet[open]:not([data-scrim="false"])'); if (!s) return;
    var p = s.querySelector('.pana-bottom-sheet__panel');
    var b = p && scroller(e.target, p);
    if (!b || b.scrollHeight <= b.clientHeight) { if (e.cancelable) e.preventDefault(); }
  }, { passive: false });
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
  var suppressClick = false;
  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    begin(e.target, e.clientY); if (!drag) return;
    var d = drag, tgt = e.target;
    function mv(ev) { if (drag === d && moveTo(ev.clientY)) { ev.preventDefault(); try { tgt.setPointerCapture(e.pointerId); } catch (x) {} } }
    function up() {
      document.removeEventListener('pointermove', mv);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      if (d.moved) suppressClick = true;
      if (drag === d) end();
      setTimeout(function () { suppressClick = false; }, 0);
    }
    document.addEventListener('pointermove', mv);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  });
  document.addEventListener('click', function (e) { if (suppressClick) { suppressClick = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  window.PanaSheet = { open: open, close: close, compact: compact };
})();
/* components/list/list.js */
/* List inline edit: one click anywhere on an editable row enters edit mode, caret at the click point.
   Mark rows with data-edit (and tabindex="0" for keyboard). On click / Enter / Space on the row
   (not on a button, link or field inside it), the row fires "pana-list-edit" (bubbles) with
   detail.offset = caret offset into the row's .pana-list__title text (null = end).
   The handler swaps the title for <textarea class="pana-list__edit"> and calls
   PanaList.focusEdit(textarea, offset) synchronously, inside the same click, so the caret lands. */
(function () {
  function caretOffset(title, x, y) {
    if (!title || x == null) return null;
    var node, off, p;
    if (document.caretPositionFromPoint) { p = document.caretPositionFromPoint(x, y); if (p) { node = p.offsetNode; off = p.offset; } }
    else if (document.caretRangeFromPoint) { p = document.caretRangeFromPoint(x, y); if (p) { node = p.startContainer; off = p.startOffset; } }
    if (!node || !title.contains(node)) return null;
    var r = document.createRange(); r.selectNodeContents(title); r.setEnd(node, off);
    return r.toString().length;
  }
  function focusEdit(field, offset) {
    var n = field.value.length, o = offset == null || offset > n ? n : Math.max(0, offset);
    field.focus({ preventScroll: true });
    field.setSelectionRange(o, o);
  }
  function rowOf(e) {
    var t = e.target;
    if (!(t instanceof Element)) return null;
    var li = t.closest('.pana-list__item[data-edit]');
    if (!li || li.classList.contains('pana-list__item--editing') || li.getAttribute('aria-disabled') === 'true') return null;
    var ctl = t.closest('button, a, input, textarea, select, [contenteditable="true"]');
    if (ctl && ctl !== li && li.contains(ctl)) return null;
    return li;
  }
  function fire(li, offset) { li.dispatchEvent(new CustomEvent('pana-list-edit', { bubbles: true, detail: { offset: offset } })); }
  // Keep the press from moving focus or starting a text selection: otherwise an open edit
  // blurs (saves, re-renders) on mousedown and the click lands on a detached row.
  document.addEventListener('mousedown', function (e) { if (e.button === 0 && rowOf(e)) e.preventDefault(); });
  document.addEventListener('click', function (e) {
    if (e.button !== 0 || e.defaultPrevented) return;
    var li = rowOf(e); if (!li) return;
    var open = document.activeElement;
    if (open && open.classList && open.classList.contains('pana-list__edit') && !li.contains(open)) {
      var list = li.parentElement, idx = Array.prototype.indexOf.call(list.children, li), x = e.clientX, y = e.clientY;
      var off0 = caretOffset(li.querySelector('.pana-list__title'), x, y);
      open.blur();
      if (!li.isConnected) {
        if (!list.id || !document.getElementById(list.id)) return;
        li = document.getElementById(list.id).children[idx];
        if (!li || !li.matches('[data-edit]')) return;
      }
      return fire(li, off0);
    }
    var sel = window.getSelection && window.getSelection();
    if (sel && !sel.isCollapsed && li.contains(sel.anchorNode)) sel.removeAllRanges();
    fire(li, caretOffset(li.querySelector('.pana-list__title'), e.clientX, e.clientY));
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var li = rowOf(e); if (!li || e.target !== li) return;
    e.preventDefault(); fire(li, null);
  });
  window.PanaList = { caretOffset: caretOffset, focusEdit: focusEdit };
})();
/* components/selector/selector.js */
/*
 * Selector behavior. Needs selector.css and icon.css.
 *
 *   PanaSelector.attach(combobox, options, value, onChange) -> {open, close, setValue, value, el}
 *     options:  [{value, label, disabled?}]
 *     onChange: function (value, option), only when the value changes.
 *     The combobox also fires a bubbling 'pana:change' event with {value, option}.
 *   PanaSelector.init(root) attaches to every [role=combobox][data-pana-options='[...]'];
 *     the current value is the option whose label matches the button text.
 *
 * Behavior:
 *  - click, Enter, Space, ArrowDown or ArrowUp opens; the list opens over the
 *    field with the selected row on top of the field's text;
 *  - focus stays on the combobox; the highlighted row is aria-activedescendant;
 *  - arrows move (no wrap), Home/End and PageUp/PageDown jump, typing jumps to
 *    a row by its first letters (and picks it directly while closed);
 *  - Enter or Space picks, Escape closes, Tab closes and moves on, clicking
 *    outside closes.
 */
(function () {
  'use strict';

  var EDGE = 16;
  var uid = 0;
  var CHECK = '<svg class="pana-icon pana-icon--sm pana-icon--accent" viewBox="0 0 24 24" fill="none" aria-hidden="true" data-icon="tick-02"><path d="M5 14L8.5 17.5L19 6.5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"/></svg>';

  function isShown(pop) {
    try { return pop.matches(':popover-open'); } catch (e) { return pop.hasAttribute('data-open'); }
  }

  function typeahead() {
    var query = '';
    var timer = 0;
    return function (key, labels, from) {
      if (key.length !== 1 || (key === ' ' && !query)) return -1;
      clearTimeout(timer);
      timer = setTimeout(function () { query = ''; }, 500);
      query += key.toLowerCase();
      var n = labels.length;
      var start = query.length === 1 ? from + 1 : from;
      for (var i = 0; i < n; i++) {
        var j = (start + i + n) % n;
        if ((labels[j] || '').trim().toLowerCase().indexOf(query) === 0) return j;
      }
      return -1;
    };
  }

  function attach(combobox, options, value, onChange, config) {
    if (combobox._panaSelector) return combobox._panaSelector;
    // Preserve the older PanaUI presentation without duplicating its controller.
    var legacyUI = !!(config && config.legacyUI);
    var edgeInset = legacyUI ? 8 : EDGE;
    var field = combobox.closest('.pana-selector') || combobox.parentElement;
    var small = field.classList.contains('pana-selector--sm');
    var text = combobox.querySelector('span') || (legacyUI ? null : combobox);
    var chevron = legacyUI && field.querySelector('[data-state]');
    var listId = combobox.getAttribute('aria-controls') || ('pana-listbox-' + (++uid));
    var label = combobox.id && document.querySelector('label[for="' + combobox.id + '"]');

    combobox.setAttribute('role', 'combobox');
    combobox.setAttribute('aria-haspopup', 'listbox');
    combobox.setAttribute('aria-expanded', 'false');
    combobox.setAttribute('aria-controls', listId);

    var layer = document.createElement('div');
    layer.className = 'pana-selector-layer';
    layer.setAttribute('popover', 'auto');
    var list = document.createElement('div');
    list.className = 'pana-selector-list';
    list.id = listId;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', label ? label.textContent : 'Options');
    layer.appendChild(list);
    document.body.appendChild(layer);

    var api = {value: value, onChange: onChange, el: layer, trigger: combobox};
    var highlight = -1;
    var byKeyboard = false;
    var hover = -1;
    var findByTyping = typeahead();

    function selectedIndex() {
      for (var i = 0; i < options.length; i++) if (options[i].value === api.value) return i;
      return -1;
    }
    function enabled() {
      var r = [];
      options.forEach(function (o, i) { if (!o.disabled) r.push(i); });
      return r;
    }

    function build() {
      list.innerHTML = '';
      options.forEach(function (o, i) {
        var selected = o.value === api.value;
        var row = document.createElement('div');
        row.className = 'pana-selector-option' + (small ? ' pana-selector-option--sm' : '');
        row.id = listId + '-option-' + i;
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(selected));
        if (o.disabled) row.setAttribute('aria-disabled', 'true');
        var name = document.createElement('span');
        name.className = 'pana-selector-option__label';
        name.textContent = o.label;
        row.appendChild(name);
        if (selected) row.insertAdjacentHTML('beforeend', CHECK);
        list.appendChild(row);
      });
    }

    function paint() {
      var rows = list.children;
      for (var i = 0; i < rows.length; i++) {
        if (i === highlight) rows[i].setAttribute('data-highlight', byKeyboard && (!legacyUI || i !== hover) ? 'keyboard' : 'pointer');
        else rows[i].removeAttribute('data-highlight');
      }
      if (isShown(layer) && highlight >= 0) {
        combobox.setAttribute('aria-activedescendant', listId + '-option-' + highlight);
        if (rows[highlight]) rows[highlight].scrollIntoView({block: 'nearest'});
      } else {
        combobox.removeAttribute('aria-activedescendant');
      }
    }

    // Open over the field so the selected row sits on the field's text.
    function place() {
      var f = field.getBoundingClientRect();
      var row = list.children[Math.max(0, selectedIndex())];
      var h = layer.offsetHeight;
      var w = layer.offsetWidth;
      var rowCenter = row ? row.offsetTop - list.scrollTop + row.offsetHeight / 2 : 0;
      var top = f.top + f.height / 2 - rowCenter - 1;
      top = Math.min(Math.max(top, 0), Math.max(0, window.innerHeight - h - edgeInset));
      var left = Math.max(0, Math.min(f.left, window.innerWidth - w - edgeInset));
      layer.style.left = left + 'px';
      layer.style.top = top + 'px';
      layer.style.transformOrigin = (f.width / 2) + 'px ' + Math.round(rowCenter) + 'px';
    }

    function open(edge) {
      if (combobox.getAttribute('aria-disabled') === 'true' || isShown(layer)) return;
      build();
      var s = selectedIndex();
      var en = enabled();
      highlight = s >= 0 ? s : (edge === 'last' ? en[en.length - 1] : en[0]);
      byKeyboard = edge != null;
      hover = -1;
      layer.style.minWidth = field.getBoundingClientRect().width + 'px';
      layer.showPopover(legacyUI ? undefined : { source: field });
      layer.setAttribute('data-open', '');
      place();
      combobox.setAttribute('aria-expanded', 'true');
      if (chevron) chevron.setAttribute('data-state', 'expanded');
      paint();
    }
    function close(refocus) {
      if (isShown(layer)) { try { layer.hidePopover(); } catch (e) {} }
      layer.removeAttribute('data-open');
      highlight = -1;
      hover = -1;
      if (chevron) chevron.setAttribute('data-state', 'collapsed');
      combobox.setAttribute('aria-expanded', 'false');
      combobox.removeAttribute('aria-activedescendant');
      if (refocus !== false) combobox.focus({preventScroll: true});
    }
    function choose(i) {
      var o = options[i];
      if (!o || o.disabled) return;
      var changed = o.value !== api.value;
      api.value = o.value;
      if (text) text.textContent = o.label;
      close();
      if (changed) {
        if (api.onChange) api.onChange(o.value, o);
        combobox.dispatchEvent(new CustomEvent('pana:change', {bubbles: true, detail: {value: o.value, option: o}}));
      }
    }
    function move(i, resetHover) { highlight = i; byKeyboard = true; if (resetHover) hover = -1; paint(); }

    api.open = open;
    api.close = close;
    api.setValue = function (v) {
      api.value = v;
      var i = selectedIndex();
      if (text && i >= 0) text.textContent = options[i].label;
    };

    layer.addEventListener('toggle', function (e) {
      if (e.newState === 'closed') {
        if (legacyUI) {
          highlight = hover = -1;
          combobox.removeAttribute('aria-activedescendant');
          if (chevron) chevron.setAttribute('data-state', 'collapsed');
        }
        combobox.setAttribute('aria-expanded', 'false');
        layer.removeAttribute('data-open');
      }
    });

    var wasOpen = false;
    field.addEventListener('pointerdown', function () { wasOpen = isShown(layer); });
    field.addEventListener('click', function (e) {
      if (wasOpen) { wasOpen = false; return; }
      if (isShown(layer)) close();
      else { combobox.focus({preventScroll: true}); open(e.detail === 0 ? 'first' : null); }
    });

    combobox.addEventListener('keydown', function (e) {
      if (combobox.getAttribute('aria-disabled') === 'true') return;
      var opened = isShown(layer);
      var en = enabled();
      var p = en.indexOf(highlight);

      if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        var j = findByTyping(e.key, options.map(function (o) { return o.label; }), opened ? highlight : selectedIndex());
        if (j >= 0) { if (opened) move(j); else choose(j); }
        return;
      }
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          if (!opened) open('first'); else move(en[Math.min(p + 1, en.length - 1)], true);
          break;
        case 'ArrowUp':
          e.preventDefault();
          if (!opened) open('last'); else move(en[Math.max(p - 1, 0)], true);
          break;
        case 'Home': case 'PageUp':
          if (opened) { e.preventDefault(); move(en[0]); }
          break;
        case 'End': case 'PageDown':
          if (opened) { e.preventDefault(); move(en[en.length - 1]); }
          break;
        case ' ': case 'Enter':
          e.preventDefault();
          if (opened) { if (highlight >= 0) choose(highlight); } else open('first');
          break;
        case 'Escape':
          if (opened) { e.preventDefault(); e.stopPropagation(); close(); }
          break;
        case 'Tab':
          if (opened) close(false);
          break;
      }
    });

    list.addEventListener('pointermove', function (e) {
      var row = e.target.closest('[role=option]');
      if (!row) return;
      var i = Array.prototype.indexOf.call(list.children, row);
      if (i !== highlight || (legacyUI ? i !== hover : byKeyboard)) { hover = i; highlight = i; byKeyboard = false; paint(); }
    });
    if (legacyUI) list.addEventListener('pointerleave', function () { hover = -1; paint(); });
    list.addEventListener('click', function (e) {
      var row = e.target.closest('[role=option]');
      if (row) choose(Array.prototype.indexOf.call(list.children, row));
    });

    combobox._panaSelector = api;
    return api;
  }

  function init(root) {
    (root || document).querySelectorAll('[role=combobox][data-pana-options]').forEach(function (c) {
      var options = JSON.parse(c.getAttribute('data-pana-options'));
      var current = c.textContent.trim();
      var value = null;
      options.forEach(function (o) { if (o.label === current) value = o.value; });
      attach(c, options, value);
    });
  }

  window.PanaSelector = {attach: attach, init: init};
})();
/* components/dropdown/dropdown.js */
/*
 * Menu behavior for Dropdown Menu and its More menu variant. Needs dropdown.css.
 *
 *   PanaMenu.attach(trigger, items, onSelect, options) -> {open, close, isOpen, setItems, el}
 *     options: {align: 'start' | 'end'}; 'end' lines the menu's right edge up with
 *     the trigger's right edge. Default 'start'. Also data-pana-menu-align.
 *     items: [
 *       {label, value?, disabled?, destructive?}           Item
 *       {type: 'checkbox', label, checked?, disabled?}     Checkbox Item (stays open)
 *       {type: 'radio-group', label?, items: [{label, value?, checked?}]}
 *                                                          Radio Group of Radio Items
 *       {type: 'group', label?, items: [...]}              Group
 *       {type: 'divider'}                                  Divider
 *       {label, items: [...]}                              Submenu
 *     ]
 *     onSelect: function (value, item, event); value is item.value or the label.
 *     The trigger also fires a bubbling 'pana:select' event with {value, item}.
 *   PanaMenu.init(root) attaches to every [data-pana-menu='[...items JSON...]'],
 *     reading [data-pana-menu-align='end'] if present.
 *
 * Behavior:
 *  - click, Enter, Space or ArrowDown opens on the first row, ArrowUp on the last;
 *  - arrows move and wrap, Home/End and PageUp/PageDown jump, typing jumps to a
 *    row by its first letters;
 *  - Enter, Space or click chooses; Escape closes and refocuses the trigger;
 *    Tab closes and moves on; clicking outside closes;
 *  - the pointer moves focus as it hovers rows;
 *  - checkbox and radio rows toggle in place and keep the menu open;
 *  - a submenu opens on hover, click, Enter or ArrowRight; ArrowLeft or
 *    Escape closes it back to its row;
 *  - the menu is at least as wide as the trigger and 160px, and opens 4px below the trigger, start-aligned (or end-aligned), and flips above or
 *    shifts when there is no room.
 */
(function () {
  'use strict';

  var GAP = 4;
  var EDGE = 8;
  var uid = 0;

  function isShown(pop) {
    try { return pop.matches(':popover-open'); } catch (e) { return pop.hasAttribute('data-open'); }
  }

  // Jump to the row whose label starts with what was typed in the last 500ms.
  function typeahead() {
    var query = '';
    var timer = 0;
    return function (key, labels, from) {
      if (key.length !== 1 || (key === ' ' && !query)) return -1;
      clearTimeout(timer);
      timer = setTimeout(function () { query = ''; }, 500);
      query += key.toLowerCase();
      var n = labels.length;
      var start = query.length === 1 ? from + 1 : from;
      for (var i = 0; i < n; i++) {
        var j = (start + i + n) % n;
        if ((labels[j] || '').trim().toLowerCase().indexOf(query) === 0) return j;
      }
      return -1;
    };
  }

  function place(layer, trigger, align) {
    var t = trigger.getBoundingClientRect();
    var w = layer.offsetWidth;
    var h = layer.offsetHeight;
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var below = !(t.bottom + GAP + h > vh - EDGE && t.top - GAP - h >= EDGE);
    var want = align === 'end' ? t.right - w : t.left;
    var x = Math.max(EDGE, Math.min(want, vw - w - EDGE));
    var y = below ? t.bottom + GAP : t.top - GAP - h;
    layer.setAttribute('data-side', below ? 'below' : 'above');
    layer.style.transformOrigin = (t.left + t.width / 2 - x) + 'px ' + (below ? '0' : '100%');
    layer.style.left = x + 'px';
    layer.style.top = y + 'px';
  }

  function attach(trigger, items, onSelect, options) {
    var align = (options && options.align) || trigger.getAttribute('data-pana-menu-align') || 'start';
    if (trigger._panaMenu) {
      trigger._panaMenu.align = align;
      trigger._panaMenu.setItems(items);
      if (onSelect) trigger._panaMenu.onSelect = onSelect;
      return trigger._panaMenu;
    }
    var legacyUI = !!(options && options.legacyUI);
    var small = trigger.classList.contains('pana-button--sm') || (legacyUI && trigger.getAttribute('data-size') === 'sm');
    var id = 'pana-menu-' + (++uid);

    var layer = document.createElement('div');
    layer.className = 'pana-menu-layer';
    layer.setAttribute('popover', 'auto');
    var list = document.createElement('div');
    list.className = 'pana-menu';
    list.id = id;
    list.setAttribute('role', 'menu');
    list.setAttribute('tabindex', '-1');
    list.setAttribute('aria-label', trigger.getAttribute('aria-label') || trigger.textContent.trim() || 'Menu');
    layer.appendChild(list);
    document.body.appendChild(layer);

    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', id);

    var api = {el: layer, list: list, trigger: trigger, onSelect: onSelect, align: align};
    var findByTyping = typeahead();

    var ROW = '[role^=menuitem]';
    var CHECK = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M8.5 2.5L4 7.5L1.5 5" stroke="currentColor" ' +
      'stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var CHEVRON = '<svg class="pana-icon pana-icon--sm pana-menu__chevron" viewBox="0 0 24 24" fill="none" aria-hidden="true" data-icon="arrow-right-01"><path d="M9.00005 6C9.00005 6 15 10.4189 15 12C15 13.5812 9 18 9 18" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"/></svg>';

    // Rows that belong to this panel, not to a submenu inside it.
    function rows(panel) {
      return Array.prototype.slice.call(panel.querySelectorAll(ROW)).filter(function (r) {
        return r.closest('.pana-menu') === panel;
      });
    }

    function makeRow(item, role) {
      var row = document.createElement('div');
      row.className = 'pana-menu__item' + (small ? ' pana-menu__item--sm' : '') +
        (item.destructive ? ' pana-menu__item--destructive' : '');
      row.setAttribute('role', role);
      row.setAttribute('tabindex', '-1');
      if (item.disabled) row.setAttribute('aria-disabled', 'true');
      var label = document.createElement('span');
      label.className = 'pana-menu__label';
      label.textContent = item.label;
      row.appendChild(label);
      row._item = item;
      return row;
    }

    function makeGroup(item) {
      var group = document.createElement('div');
      group.className = 'pana-menu__group';
      group.setAttribute('role', 'group');
      if (item.label) group.setAttribute('aria-label', item.label);
      return group;
    }

    function build(panel, list) {
      (list || []).forEach(function (item) {
        if (item.type === 'divider') {
          var d = document.createElement('div');
          d.className = 'pana-menu__divider';
          d.setAttribute('role', 'separator');
          panel.appendChild(d);
        } else if (item.type === 'group') {
          var g = makeGroup(item);
          build(g, item.items);
          panel.appendChild(g);
        } else if (item.type === 'radio-group') {
          var rg = makeGroup(item);
          (item.items || []).forEach(function (r) {
            var row = makeRow(r, 'menuitemradio');
            row.setAttribute('aria-checked', r.checked ? 'true' : 'false');
            row.insertAdjacentHTML('beforeend', '<span class="pana-menu__radio" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg></span>');
            rg.appendChild(row);
          });
          panel.appendChild(rg);
        } else if (item.type === 'checkbox') {
          var cb = makeRow(item, 'menuitemcheckbox');
          cb.setAttribute('aria-checked', item.checked ? 'true' : 'false');
          cb.insertAdjacentHTML('beforeend', '<span class="pana-menu__checkbox" aria-hidden="true">' + CHECK + '</span>');
          panel.appendChild(cb);
        } else if (item.items) {
          panel.appendChild(makeSubmenu(item));
        } else {
          panel.appendChild(makeRow(item, 'menuitem'));
        }
      });
    }

    // Submenu: a row plus its own panel, opened to the side of the row.
    function makeSubmenu(item) {
      var row = makeRow(item, 'menuitem');
      var subId = id + '-' + (++uid);
      row.setAttribute('aria-haspopup', 'menu');
      row.setAttribute('aria-expanded', 'false');
      row.setAttribute('aria-controls', subId);
      row.insertAdjacentHTML('beforeend', CHEVRON);
      var sub = document.createElement('div');
      sub.className = 'pana-menu pana-menu--sub';
      sub.id = subId;
      sub.setAttribute('role', 'menu');
      sub.setAttribute('tabindex', '-1');
      sub.setAttribute('aria-label', item.label);
      build(sub, item.items);
      row.appendChild(sub);
      row._sub = sub;
      return row;
    }

    function openSub(row, focus) {
      if (!row._sub) return;
      row.setAttribute('aria-expanded', 'true');
      if (focus) rows(row._sub)[0].focus({preventScroll: true});
    }
    function closeSubs(panel, except) {
      rows(panel).forEach(function (r) {
        if (r._sub && r !== except) { r.setAttribute('aria-expanded', 'false'); closeSubs(r._sub); }
      });
    }

    api.setItems = function (newItems) {
      list.innerHTML = '';
      build(list, newItems);
    };
    api.setItems(items);

    function focusRow(i) {
      var all = rows(list);
      if (!all.length) return;
      all[(i + all.length) % all.length].focus();
    }

    function open(where) {
      if (isShown(layer)) return;
      // At least the trigger's width and 160px, never wider than the viewport allows.
      list.style.minWidth = 'min(max(160px, ' + trigger.offsetWidth + 'px), 100vw - 2 * var(--pana-space-4))';
      layer.showPopover(legacyUI ? undefined : { source: trigger });
      layer.setAttribute('data-open', '');
      place(layer, trigger, api.align);
      trigger.setAttribute('aria-expanded', 'true');
      if (trigger._panaTooltip) trigger._panaTooltip.hide();
      if (where === 'first') focusRow(0);
      else if (where === 'last') focusRow(-1);
      else list.focus({preventScroll: true});
    }
    function close(refocus) {
      closeSubs(list);
      if (isShown(layer)) { try { layer.hidePopover(); } catch (e) {} }
      layer.removeAttribute('data-open');
      trigger.setAttribute('aria-expanded', 'false');
      if (refocus !== false) trigger.focus({preventScroll: true});
    }
    api.open = open;
    api.close = close;
    api.isOpen = function () { return isShown(layer); };

    // Light dismiss (click outside) closes the popover without calling close().
    layer.addEventListener('toggle', function (e) {
      if (e.newState === 'closed') {
        closeSubs(list);
        trigger.setAttribute('aria-expanded', 'false');
        layer.removeAttribute('data-open');
      }
    });

    // A click on the trigger while open: light dismiss already closed it on pointerdown.
    var wasOpen = false;
    trigger.addEventListener('pointerdown', function () { wasOpen = isShown(layer); });
    trigger.addEventListener('click', function (e) {
      e.stopPropagation();
      if (wasOpen) { wasOpen = false; return; }
      if (isShown(layer)) close();
      else open(e.detail === 0 ? 'first' : null); // detail 0: keyboard click
    });
    trigger.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) open('first');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        open('last');
      }
    });

    function emit(item, event) {
      var value = item.value != null ? item.value : item.label;
      if (item.onClick) item.onClick(item, event);
      if (api.onSelect) api.onSelect(value, item, event);
      trigger.dispatchEvent(new CustomEvent('pana:select', {bubbles: true, detail: {value: value, item: item}}));
    }

    function choose(row, event) {
      if (!row || row.getAttribute('aria-disabled') === 'true') return;
      var role = row.getAttribute('role');
      var item = row._item;
      if (row._sub) return openSub(row, true);
      if (role === 'menuitemcheckbox') {
        item.checked = row.getAttribute('aria-checked') !== 'true';
        row.setAttribute('aria-checked', String(item.checked));
        return emit(item, event);
      }
      if (role === 'menuitemradio') {
        if (row.getAttribute('aria-checked') === 'true') return;
        rows(row.closest('.pana-menu')).forEach(function (r) {
          if (r.parentNode === row.parentNode && r.getAttribute('role') === 'menuitemradio') {
            r.setAttribute('aria-checked', 'false');
            r._item.checked = false;
          }
        });
        row.setAttribute('aria-checked', 'true');
        item.checked = true;
        return emit(item, event);
      }
      close();
      emit(item, event);
    }

    layer.addEventListener('click', function (e) {
      var row = e.target.closest(ROW);
      if (row && !row._sub) choose(row, e);
      else if (row && e.target.closest('.pana-menu') === row.closest('.pana-menu')) openSub(row, e.detail === 0);
    });
    layer.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var row = e.target.closest(ROW);
      if (!row || document.activeElement === row) return;
      row.focus({preventScroll: true});
      closeSubs(row.closest('.pana-menu'), row);
      if (row._sub) openSub(row, false);
    });
    list.addEventListener('pointerleave', function (e) {
      if (e.pointerType !== 'touch' && list.contains(document.activeElement) && !list.querySelector('[aria-expanded=true]')) {
        list.focus({preventScroll: true});
      }
    });
    layer.addEventListener('keydown', function (e) {
      var panel = document.activeElement.closest('.pana-menu') || list;
      var all = rows(panel);
      var i = all.indexOf(document.activeElement);
      var cur = all[i];
      var parentRow = panel === list ? null : panel.parentNode;
      if (!legacyUI || e.key === 'Escape') e.stopPropagation();
      function go(j) { e.preventDefault(); if (!all.length) return; closeSubs(panel); all[(j + all.length) % all.length].focus(); }
      switch (e.key) {
        case 'ArrowDown': go(i < 0 ? 0 : i + 1); break;
        case 'ArrowUp': go(i < 0 ? -1 : i - 1); break;
        case 'Home': case 'PageUp': go(0); break;
        case 'End': case 'PageDown': go(-1); break;
        case 'ArrowRight':
          if (cur && cur._sub) { e.preventDefault(); openSub(cur, true); }
          break;
        case 'ArrowLeft':
          if (parentRow) { e.preventDefault(); closeSubs(parentRow.closest('.pana-menu')); parentRow.focus(); }
          break;
        case 'Enter': case ' ':
          e.preventDefault();
          if (!e.repeat && cur) choose(cur, e);
          break;
        case 'Escape':
          e.preventDefault();
          if (parentRow) { closeSubs(parentRow.closest('.pana-menu')); parentRow.focus(); } else close();
          break;
        case 'Tab': close(); break; // Tab moves on from the trigger
        default:
          var j = findByTyping(e.key, all.map(function (r) { return r.querySelector('.pana-menu__label').textContent; }), i);
          if (j >= 0) { e.preventDefault(); all[j].focus(); }
      }
    });

    trigger._panaMenu = api;
    return api;
  }

  function init(root) {
    (root || document).querySelectorAll('[data-pana-menu]').forEach(function (t) {
      attach(t, JSON.parse(t.getAttribute('data-pana-menu')));
    });
  }

  window.PanaMenu = {attach: attach, init: init};
})();
/* components/buttongroup/buttongroup.js */
/* ButtonGroup roving focus: one tab stop, arrows move, Home/End jump, wraps.
   PanaButtonGroup.attach(groupEl) or auto on [data-pana-roving]. */
(function () {
  function attach(group) {
    var vertical = group.classList.contains('pana-button-group--vertical');
    function items() { return Array.prototype.slice.call(group.querySelectorAll(':scope > button, :scope > a[href]')); }
    function setStop(el) { items().forEach(function (b) { b.tabIndex = b === el ? 0 : -1; }); }
    var list = items();
    setStop(list.filter(function (b) { return b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true'; })[0] || list[0]);
    group.addEventListener('focusin', function (e) { if (e.target.parentNode === group) setStop(e.target); });
    group.addEventListener('keydown', function (e) {
      var l = items(), i = l.indexOf(document.activeElement), n;
      if (i < 0) return;
      var next = vertical ? 'ArrowDown' : 'ArrowRight', prev = vertical ? 'ArrowUp' : 'ArrowLeft';
      if (e.key === next) n = (i + 1) % l.length;
      else if (e.key === prev) n = (i - 1 + l.length) % l.length;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = l.length - 1;
      else return;
      e.preventDefault();
      l[n].focus();
    });
  }
  window.PanaButtonGroup = { attach: attach };
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[data-pana-roving]').forEach(attach);
  });
})();
/* components/togglebutton/togglebutton.js */
/* ToggleButton: click flips aria-pressed and dispatches "pana-toggle"
   ({detail: {pressed}}); preventDefault() on that event reverts the flip.
   Buttons inside a .pana-toggle-button-group are left to the group. */
(function () {
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.pana-toggle-button[aria-pressed]');
    if (!b || b.closest('.pana-toggle-button-group')) return;
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') return;
    var next = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(next));
    var ok = b.dispatchEvent(new CustomEvent('pana-toggle', { bubbles: true, cancelable: true, detail: { pressed: next } }));
    if (!ok) b.setAttribute('aria-pressed', String(!next));
  });
})();
/* components/togglebuttongroup/togglebuttongroup.js */
/* ToggleButtonGroup: manages aria-pressed across members and dispatches
   "pana-change" on the group with {detail: {value}} (string|null for single,
   string[] for multiple). Roving focus comes from buttongroup.js.
   PanaToggleButtonGroup.attach(el) or auto on .pana-toggle-button-group. */
(function () {
  function attach(group) {
    if (group._panaToggleGroup) return;
    group._panaToggleGroup = true;
    if (window.PanaButtonGroup) PanaButtonGroup.attach(group);
    function members() { return Array.prototype.slice.call(group.querySelectorAll(':scope > .pana-toggle-button')); }
    function value() {
      var on = members().filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; })
        .map(function (b) { return b.value || b.textContent.trim(); });
      return group.dataset.type === 'multiple' ? on : (on[0] || null);
    }
    group.addEventListener('click', function (e) {
      var b = e.target.closest('.pana-toggle-button');
      if (!b || b.parentNode !== group) return;
      if (group.getAttribute('aria-disabled') === 'true' || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
      var next = b.getAttribute('aria-pressed') !== 'true';
      if (group.dataset.type !== 'multiple') {
        members().forEach(function (m) { m.setAttribute('aria-pressed', 'false'); });
      }
      b.setAttribute('aria-pressed', String(next));
      group.dispatchEvent(new CustomEvent('pana-change', { bubbles: true, detail: { value: value() } }));
    });
    group.panaValue = value;
  }
  window.PanaToggleButtonGroup = { attach: attach };
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.pana-toggle-button-group').forEach(attach);
  });
})();
/* components/alertdialog/alertdialog.js */
/*
 * AlertDialog behavior.
 *
 * The native <dialog> already provides what an alert dialog needs:
 * showModal() makes the rest of the page inert, Escape closes it, the
 * [autofocus] button gets focus on open, and focus returns to the opener
 * on close. This file wires openers and keeps Tab cycling inside the
 * dialog (natively it would escape to the browser's address bar):
 *
 *   <button data-pana-alert-dialog-open="delete-board">Delete board</button>
 *
 * When it closes, the dialog fires "close"; dialog.returnValue is the
 * value of the button that closed it ("" for Escape).
 */
(function () {
  document.addEventListener('click', function (event) {
    var opener = event.target.closest('[data-pana-alert-dialog-open]');
    if (!opener) return;
    var dialog = document.getElementById(opener.dataset.panaAlertDialogOpen);
    if (dialog && !dialog.open) {
      dialog.returnValue = '';
      dialog.showModal();
    }
  });

  // A disabled or busy action (aria-disabled) must not close the dialog.
  document.addEventListener('submit', function (event) {
    var submitter = event.submitter;
    if (submitter && submitter.getAttribute('aria-disabled') === 'true') {
      event.preventDefault();
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Tab') return;
    var dialog = document.querySelector('dialog.pana-dialog--alert[open]');
    if (!dialog) return;
    var focusable = dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if (!focusable.length) return;
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
})();
/* components/typeahead/typeahead.js */
/* Typeahead: PanaTypeahead.attach(root, source, onSelect). source(q) returns [{label, description?, value?}]. */
(function () {
  var uid = 0;
  function attach(root, source, onSelect) {
    var input = root.querySelector('.pana-typeahead__input');
    var list = root.querySelector('.pana-typeahead__list');
    var items = [], active = -1;
    if (!list.id) list.id = 'pana-typeahead-' + (++uid);
    input.setAttribute('aria-controls', list.id);
    var canPop = typeof list.showPopover === 'function';
    if (canPop) list.setAttribute('popover', 'manual');
    function place() {
      if (list.hidden) return;
      var r = root.getBoundingClientRect(), gap = 4, vh = window.innerHeight;
      list.style.left = r.left + 'px'; list.style.width = r.width + 'px';
      var below = vh - r.bottom - gap, above = r.top - gap;
      if (below < 160 && above > below) { list.style.top = 'auto'; list.style.bottom = (vh - r.top + gap) + 'px'; list.style.maxHeight = Math.min(300, above - 8) + 'px'; }
      else { list.style.bottom = 'auto'; list.style.top = (r.bottom + gap) + 'px'; list.style.maxHeight = Math.min(300, below - 8) + 'px'; }
    }
    function show() {
      list.hidden = false;
      if (canPop && !list.matches(':popover-open')) try { list.showPopover(); } catch (e) {}
      place();
      window.addEventListener('scroll', place, true); window.addEventListener('resize', place);
    }
    function close() {
      window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place);
      if (canPop && list.matches(':popover-open')) try { list.hidePopover(); } catch (e) {}
      list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; }
    function mark(i) {
      var opts = list.querySelectorAll('[role=option]');
      opts.forEach(function (o, j) { o.setAttribute('aria-selected', String(j === i)); });
      active = i;
      if (opts[i]) { input.setAttribute('aria-activedescendant', opts[i].id); opts[i].scrollIntoView({ block: 'nearest' }); }
    }
    function pick(i) { var it = items[i]; if (!it) return; input.value = it.label; close(); if (onSelect) onSelect(it); }
    function render() {
      var q = input.value.trim();
      if (!q) return close();
      items = source(q) || [];
      list.textContent = '';
      if (!items.length) {
        var e = document.createElement('div'); e.className = 'pana-typeahead__empty'; e.textContent = 'No results';
        list.appendChild(e);
      }
      items.forEach(function (it, i) {
        var o = document.createElement('div');
        o.className = 'pana-typeahead__option'; o.setAttribute('role', 'option'); o.id = list.id + '-' + i;
        o.setAttribute('aria-selected', 'false');
        var t = document.createElement('span'); t.className = 'pana-typeahead__option-text';
        var l = document.createElement('span'); l.textContent = it.label; t.appendChild(l);
        if (it.description) { var d = document.createElement('span'); d.className = 'pana-typeahead__option-description'; d.textContent = it.description; t.appendChild(d); }
        o.appendChild(t);
        o.addEventListener('mousedown', function (ev) { ev.preventDefault(); pick(i); });
        list.appendChild(o);
      });
      show(); input.setAttribute('aria-expanded', 'true');
    }
    input.addEventListener('input', render);
    input.addEventListener('blur', close);
    input.addEventListener('keydown', function (e) {
      if (list.hidden) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); mark(Math.min(items.length - 1, active + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); mark(Math.max(0, active - 1)); }
      else if (e.key === 'Enter' && active > -1) { e.preventDefault(); pick(active); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    return { close: close };
  }
  window.PanaTypeahead = { attach: attach };
})();
/* components/popover/popover.js */
/* Popover: a button with aria-controls="<id>" toggles the .pana-popover with
   that id (popover="auto", so Escape and a click outside close it). Places it
   by data-placement (below|above|start|end) and data-alignment
   (start|center|end) with a 4px gap, flipping when it does not fit; moves
   focus to the first control inside (or the surface) and back to the trigger
   on close. Adds a visually hidden "Close popover" button unless
   data-close-button="false". Fires "pana-open-change" {detail:{isOpen}}.
   PanaPopover.attach(trigger) or automatic on [aria-controls] triggers. */
(function () {
  var GAP = 4, EDGE = 8;
  var FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

  function isOpen(pop) {
    try { return pop.matches(':popover-open'); } catch (e) { return false; }
  }

  function place(pop, trigger) {
    var t = trigger.getBoundingClientRect();
    var w = pop.offsetWidth, h = pop.offsetHeight;
    var vw = window.innerWidth, vh = window.innerHeight;
    var rtl = getComputedStyle(pop).direction === 'rtl';
    var side = pop.dataset.placement || 'below';
    var align = pop.dataset.alignment || 'start';
    var phys = side === 'start' ? (rtl ? 'right' : 'left') : side === 'end' ? (rtl ? 'left' : 'right') : side;
    var fits = {
      below: t.bottom + GAP + h <= vh - EDGE, above: t.top - GAP - h >= EDGE,
      right: t.right + GAP + w <= vw - EDGE, left: t.left - GAP - w >= EDGE
    };
    var flip = { below: 'above', above: 'below', left: 'right', right: 'left' };
    if (!fits[phys] && fits[flip[phys]]) phys = flip[phys];
    var x, y;
    if (phys === 'below' || phys === 'above') {
      y = phys === 'below' ? t.bottom + GAP : t.top - GAP - h;
      var startX = rtl ? t.right - w : t.left, endX = rtl ? t.left : t.right - w;
      x = align === 'center' ? t.left + (t.width - w) / 2 : align === 'end' ? endX : startX;
      x = Math.max(EDGE, Math.min(x, vw - w - EDGE));
    } else {
      x = phys === 'right' ? t.right + GAP : t.left - GAP - w;
      y = align === 'center' ? t.top + (t.height - h) / 2 : align === 'end' ? t.bottom - h : t.top;
      y = Math.max(EDGE, Math.min(y, vh - h - EDGE));
    }
    var logical = phys === 'below' || phys === 'above' ? phys
      : ((phys === 'left') !== rtl ? 'start' : 'end');
    pop.setAttribute('data-side', logical);
    pop.style.left = x + 'px';
    pop.style.top = y + 'px';
  }

  function attach(trigger) {
    if (trigger._panaPopover) return trigger._panaPopover;
    var pop = document.getElementById(trigger.getAttribute('aria-controls'));
    if (!pop || !pop.classList.contains('pana-popover')) return null;
    if (!pop.hasAttribute('popover')) pop.setAttribute('popover', 'auto');
    if (!pop.hasAttribute('tabindex')) pop.tabIndex = -1;
    trigger.setAttribute('aria-expanded', 'false');
    var api = {
      open: function () {
        if (isOpen(pop)) return;
        pop.showPopover({ source: trigger });
        place(pop, trigger);
        if (pop.dataset.autofocus !== 'false') {
          var first = Array.prototype.find.call(pop.querySelectorAll(FOCUSABLE), function (el) {
            return !el.classList.contains('pana-popover__close');
          });
          (first || pop).focus({ preventScroll: true });
        }
      },
      close: function () { if (isOpen(pop)) pop.hidePopover(); },
      isOpen: function () { return isOpen(pop); },
      el: pop
    };
    if (pop.dataset.closeButton !== 'false' && !pop.querySelector('.pana-popover__close')) {
      var c = document.createElement('button');
      c.type = 'button';
      c.className = 'pana-button pana-button--secondary pana-popover__close';
      c.textContent = pop.dataset.closeLabel || 'Close popover';
      c.addEventListener('click', function () { api.close(); });
      pop.appendChild(c);
    }
    var wasOpen = false;
    pop.addEventListener('toggle', function (e) {
      var open = e.newState === 'open';
      trigger.setAttribute('aria-expanded', String(open));
      if (!open && (pop.contains(document.activeElement) || document.activeElement === document.body)) {
        trigger.focus({ preventScroll: true });
      }
      trigger.dispatchEvent(new CustomEvent('pana-open-change', { bubbles: true, detail: { isOpen: open } }));
    });
    trigger.addEventListener('pointerdown', function () { wasOpen = isOpen(pop); });
    trigger.addEventListener('click', function () {
      if (trigger.getAttribute('aria-disabled') === 'true') return;
      if (wasOpen || isOpen(pop)) { wasOpen = false; api.close(); } else api.open();
    });
    window.addEventListener('resize', function () { if (isOpen(pop)) place(pop, trigger); });
    window.addEventListener('scroll', function () { if (isOpen(pop)) place(pop, trigger); }, true);
    trigger._panaPopover = api;
    return api;
  }

  window.PanaPopover = { attach: attach, place: place };
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[aria-controls]').forEach(function (t) {
      var p = document.getElementById(t.getAttribute('aria-controls'));
      if (p && p.classList.contains('pana-popover')) attach(t);
    });
  });
})();
/* components/segmentedcontrol/segmentedcontrol.js */
/* SegmentedControl: click, Arrow keys, Home/End move the checked radio (roving tabindex, skips disabled). Fires "change" on the group with detail.value (data-value or text). */
(function () {
  function items(g) { return Array.prototype.slice.call(g.querySelectorAll('.pana-segmented__item')).filter(function (b) { return !b.disabled && b.getAttribute('aria-disabled') !== 'true'; }); }
  function select(g, b, focus) {
    if (!b || b.getAttribute('aria-checked') === 'true') { if (focus && b) b.focus(); return; }
    g.querySelectorAll('.pana-segmented__item').forEach(function (x) { var on = x === b; x.setAttribute('aria-checked', on); x.tabIndex = on ? 0 : -1; });
    if (focus) b.focus();
    g.dispatchEvent(new CustomEvent('change', { bubbles: true, detail: { value: b.dataset.value || b.textContent.trim() } }));
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.pana-segmented__item'); if (!b) return;
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') return;
    select(b.closest('.pana-segmented'), b, false);
  });
  document.addEventListener('keydown', function (e) {
    var b = e.target.closest && e.target.closest('.pana-segmented__item'); if (!b) return;
    var g = b.closest('.pana-segmented'), list = items(g), i = list.indexOf(b), rtl = getComputedStyle(g).direction === 'rtl', n;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = list[(i + (rtl && e.key === 'ArrowRight' ? -1 : 1) + list.length) % list.length];
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = list[(i + (rtl && e.key === 'ArrowLeft' ? 1 : -1) + list.length) % list.length];
    else if (e.key === 'Home') n = list[0];
    else if (e.key === 'End') n = list[list.length - 1];
    else return;
    e.preventDefault(); select(g, n, true);
  });
  /* Sliding thumb: spring physics copied from the PACO segment lens (paco/segments.js):
     stiffness 300 leading / 280 trailing edge, damping 30, dt capped at 1/30s. Reduced motion snaps. */
  var rm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function bind(g) {
    if (g._panaThumb) return;
    var lens = document.createElement('span'); lens.className = 'pana-segmented__thumb'; lens.setAttribute('aria-hidden', 'true');
    g.prepend(lens);
    var sel, left = 0, right = 0, lv = 0, rv = 0, tl = 0, tr = 0, frame = 0, last = 0, ready = false;
    function draw() { lens.style.height = sel.offsetHeight + 'px'; lens.style.top = sel.offsetTop + 'px'; lens.style.width = Math.max(1, right - left) + 'px'; lens.style.transform = 'translate3d(' + left + 'px,0,0)'; }
    function stop() { cancelAnimationFrame(frame); frame = last = lv = rv = 0; }
    function bounds() { var all = g.querySelectorAll('.pana-segmented__item'); sel = g.querySelector('.pana-segmented__item[aria-checked="true"]') || all[0]; tl = sel.offsetLeft; tr = tl + sel.offsetWidth; }
    function snap() { stop(); bounds(); left = tl; right = tr; draw(); ready = right > left; g.classList.toggle('has-pana-thumb', ready); }
    function tick(t) {
      if (rm && rm.matches) { snap(); return; }
      var dt = Math.min(last ? (t - last) / 1000 : 1 / 60, 1 / 30); last = t;
      var dir = tl + tr - left - right;
      lv += ((dir < 0 ? 300 : 280) * (tl - left) - 30 * lv) * dt;
      rv += ((dir > 0 ? 300 : 280) * (tr - right) - 30 * rv) * dt;
      left += lv * dt; right += rv * dt; draw();
      if (Math.abs(tl - left) + Math.abs(tr - right) < .15 && Math.abs(lv) + Math.abs(rv) < 1) { left = tl; right = tr; draw(); stop(); return; }
      frame = requestAnimationFrame(tick);
    }
    function move() { bounds(); if (!ready || (rm && rm.matches)) { snap(); return; } if (!frame) frame = requestAnimationFrame(tick); }
    g._panaThumb = { snap: snap, move: move };
    new MutationObserver(move).observe(g, { attributes: true, subtree: true, attributeFilter: ['aria-checked'] });
    if (window.ResizeObserver) new ResizeObserver(function () { if (frame) move(); else snap(); }).observe(g);
    window.addEventListener('resize', snap);
    if (document.fonts) document.fonts.ready.then(snap);
    snap();
  }
  function bindAll() { document.querySelectorAll('.pana-segmented').forEach(bind); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindAll); else bindAll();
  window.PanaSegmented = { bind: bind };
})();
/* components/contextmenu/contextmenu.js */
/* ContextMenu: PanaContextMenu.attach(el, items, onSelect(value, item, target)); auto on [data-pana-context-menu]. */
(function () {
  var menu, current;
  function close() { if (menu) menu.hidden = true; if (current && current.ret) current.ret.focus(); current = null; }
  function rows() { return [].slice.call(menu.querySelectorAll('[role=menuitem]:not([aria-disabled=true])')); }
  function open(target, items, onSelect, x, y) {
    if (!menu) {
      menu = document.createElement('div'); menu.className = 'pana-menu pana-context-menu';
      menu.setAttribute('role', 'menu'); menu.tabIndex = -1; menu.hidden = true; document.body.appendChild(menu);
      menu.addEventListener('keydown', function (e) {
        var r = rows(), i = r.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); r[(i + 1) % r.length].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); r[(i - 1 + r.length) % r.length].focus(); }
        else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (document.activeElement._pick) document.activeElement._pick(); }
      });
      document.addEventListener('pointerdown', function (e) { if (current && !menu.contains(e.target)) close(); }, true);
      window.addEventListener('blur', close); window.addEventListener('resize', close);
      document.addEventListener('scroll', function () { if (current) close(); }, true);
    }
    menu.textContent = '';
    menu.setAttribute('aria-label', target.getAttribute('aria-label') || 'Actions');
    items.forEach(function (it) {
      if (it.type === 'divider') { var d = document.createElement('div'); d.className = 'pana-menu__divider'; d.setAttribute('role', 'separator'); menu.appendChild(d); return; }
      var r = document.createElement('div');
      r.className = 'pana-menu__item' + (it.destructive ? ' pana-menu__item--destructive' : '');
      r.setAttribute('role', 'menuitem'); r.tabIndex = -1;
      if (it.disabled) r.setAttribute('aria-disabled', 'true');
      var l = document.createElement('span'); l.className = 'pana-menu__label'; l.textContent = it.label; r.appendChild(l);
      r._pick = function () { if (it.disabled) return; var t = current && current.target; current.ret = null; close(); if (onSelect) onSelect(it.value || it.label, it, t); };
      r.addEventListener('click', r._pick);
      r.addEventListener('pointermove', function () { if (!it.disabled) r.focus({ preventScroll: true }); });
      menu.appendChild(r);
    });
    current = { target: target, ret: document.activeElement };
    menu.hidden = false;
    var w = menu.offsetWidth, h = menu.offsetHeight, m = 8;
    menu.style.left = Math.max(m, Math.min(x, innerWidth - w - m)) + 'px';
    menu.style.top = Math.max(m, y + h > innerHeight - m ? y - h : y) + 'px';
    var first = rows()[0]; (first || menu).focus({ preventScroll: true });
  }
  function attach(el, items, onSelect) {
    var press;
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); open(el, items, onSelect, e.clientX, e.clientY); });
    el.addEventListener('keydown', function (e) {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault(); var b = el.getBoundingClientRect(); open(el, items, onSelect, b.left + 16, b.top + b.height / 2);
      }
    });
    el.addEventListener('touchstart', function (e) { var t = e.touches[0]; press = setTimeout(function () { open(el, items, onSelect, t.clientX, t.clientY); }, 500); }, { passive: true });
    ['touchend', 'touchmove', 'touchcancel'].forEach(function (n) { el.addEventListener(n, function () { clearTimeout(press); }, { passive: true }); });
  }
  function init(root) {
    (root || document).querySelectorAll('[data-pana-context-menu]').forEach(function (el) {
      if (el._panaCtx) return; el._panaCtx = true; attach(el, JSON.parse(el.dataset.panaContextMenu));
    });
  }
  window.PanaContextMenu = { attach: attach, open: open, close: close, init: init };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(); }); else init();
})();
/* components/numberinput/numberinput.js */
/* NumberInput: ArrowUp/Down step by data-step (default 1, Shift x10), clamp to aria-valuemin/max on keys and blur, keep aria-valuenow in sync. Fires "change". */
(function () {
  function bounds(t) {
    var mn = t.getAttribute('aria-valuemin'), mx = t.getAttribute('aria-valuemax');
    return [mn === null ? -Infinity : +mn, mx === null ? Infinity : +mx];
  }
  function commit(t, v) {
    var b = bounds(t);
    v = Math.min(b[1], Math.max(b[0], v));
    var dp = (String(t.dataset.step || 1).split('.')[1] || '').length;
    var s = dp ? v.toFixed(dp) : String(Math.round(v * 1e6) / 1e6);
    if (t.value !== s) { t.value = s; t.dispatchEvent(new Event('change', { bubbles: true })); }
    t.setAttribute('aria-valuenow', s);
  }
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (!t.matches || !t.matches('input[role=spinbutton]') || t.getAttribute('aria-disabled') === 'true') return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    var step = (+t.dataset.step || 1) * (e.shiftKey ? 10 : 1);
    commit(t, (parseFloat(t.value) || 0) + (e.key === 'ArrowUp' ? step : -step));
  });
  document.addEventListener('focusout', function (e) {
    var t = e.target;
    if (!t.matches || !t.matches('input[role=spinbutton]')) return;
    var v = parseFloat(String(t.value).replace(/,/g, ''));
    if (isNaN(v)) { t.value = t.getAttribute('aria-valuenow') || ''; return; }
    commit(t, v);
  });
})();
