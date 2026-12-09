// The read-only phone view (whiteboard-frontend.md, sections 4 and 16; product
// 6.11; mockup Phone.dc.html). A device whose only pointer is a finger, with no
// hover, gets it, whatever its width; anything with a mouse or a trackpad gets
// the full editor. The board then shows the same store, sync loop and drawing,
// with no tools, no selection and no editor: one finger pans, two fingers pan
// and pinch to zoom, a tap opens a link, and "Fit" fits.
//
// ?phone=1 forces the phone view on any device, so it can be checked on a
// computer (the browser flows, and a look on the host).
const QUERY = '(pointer: coarse) and (hover: none)';

export function isPhone() {
  if (new URLSearchParams(location.search).get('phone') === '1') return true;
  return !!window.matchMedia?.(QUERY).matches;
}

// Calls `onChange(isPhone())` when the device changes between the two (a
// tablet that gets a mouse, say). Returns a function that stops listening.
export function watchPhone(onChange) {
  const media = window.matchMedia?.(QUERY);
  if (!media) return () => {};
  const fn = () => onChange(isPhone());
  media.addEventListener('change', fn);
  return () => media.removeEventListener('change', fn);
}
