// The version of this GUI bundle. dev/bump_version.py rewrites the next line
// together with "version" in manifest.json after each merge, and a test checks
// that the two agree, so the number cannot drift. Do not edit it by hand.
export const GUI_VERSION = '0.13.10';

// What the list's footer says. `backend` is the host's manifest version from
// list_boards (null when the list did not load, or an older host did not send
// it). `mismatch` is true when both are known and differ: a cached old bundle
// in the browser, or a host that was not updated (issue #67).
export function versionNote(gui = GUI_VERSION, backend = null) {
  const known = typeof backend === 'string' && backend !== '' && backend !== 'unknown';
  return { gui, backend: known ? backend : null, mismatch: known && backend !== gui };
}
