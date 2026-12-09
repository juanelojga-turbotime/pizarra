// Draws a board card thumbnail from Elements, at once (issue #118; whiteboard-
// frontend.md, section 15, "Thumbnails"). The board screen calls it when an
// Editor leaves a board they changed, or after THUMB_IDLE_MS idle; "Refresh
// thumbnail" in the list calls it too. It is synchronous, so it still runs
// while the tab closes (pagehide): toDataURL, not toBlob.
import { renderThumbnail } from './png.js';
import { readLightTokens } from './canvas/tokens.js';
import { drawnBox } from './canvas/scene.js';
import { arrowGeometry } from './canvas/draw/arrow.js';
import { makeLayoutCache } from './text/layout.js';
import { THUMB_QUALITY } from './limits.js';

// The canvas as base64 WebP, or JPEG where the browser cannot make WebP
// (toDataURL then gives a PNG). {image, url}, or null when it can make neither.
export function encodeNow(canvas) {
  for (const type of ['image/webp', 'image/jpeg']) {
    let url = '';
    try {
      url = canvas.toDataURL(type, THUMB_QUALITY);
    } catch {
      url = '';
    }
    if (url.startsWith(`data:${type};base64,`)) return { image: url.slice(url.indexOf(',') + 1), url };
  }
  return null;
}

// The picture of `els` with the light theme's tokens: {image, url}, with
// image '' and url null for an empty board (the save clears the picture), or
// null when the browser could not draw or encode it.
export function thumbImage(els, t) {
  const tokens = readLightTokens();
  const measureCtx = document.createElement('canvas').getContext('2d');
  const layout = makeLayoutCache((font) => (s) => { measureCtx.font = font; return measureCtx.measureText(s).width; });
  const byId = new Map(els.map((el) => [el.id, el]));
  const box = (el) => drawnBox(el, layout, tokens);
  const boxOf = (id) => { const el = byId.get(id); return el && el.type !== 'arrow' ? box(el) : null; };
  const authorLabel = (el) => (el.author_via === 'pana'
    ? el.author_pana || t('who.pana', { name: el.author_name || t('who.someone') }) : el.author_name);
  let out;
  try {
    out = renderThumbnail(els, {
      tokens, layout, authorLabel, placeholder: '',
      arrowGeo: (el) => arrowGeometry(el, boxOf, layout, tokens), drawnBox: box,
    });
  } catch {
    return null;
  }
  if (!out) return { image: '', url: null };
  return encodeNow(out.canvas);
}
