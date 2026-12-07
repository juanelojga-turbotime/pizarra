// Boot, language, theme and routing (pizarra-frontend.md, section 4).
// Release 0.1.1 has no board yet: it always opens the probe screen. From step 2
// the board list is the start screen and the probe opens with ?probe=1.
import { makeApi } from './api.js';
import { pickLanguage, makeT } from './i18n.js';
import { startProbe } from './probe.js';

// Every address parameter the GUI reads goes through here and is declared under
// "links" in manifest.json. Values are untrusted: only shown as text, or looked up.
export function params() {
  const q = new URLSearchParams(location.search);
  return { board: q.get('board'), probe: q.get('probe') };
}

export function start(trick, { sdkUrl = '', sdkError = null } = {}) {
  const lang = pickLanguage(navigator.languages || [navigator.language]);
  document.documentElement.lang = lang;
  const t = makeT(lang);
  const api = makeApi(trick);
  const view = document.getElementById('view');
  startProbe({ view, api, t, lang, params: params(), sdkUrl, sdkError });
}
