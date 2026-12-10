// Draws a board card thumbnail from Elements, at once (issue #118; whiteboard-
// frontend.md, section 15, "Thumbnails"). The board screen calls it when an
// Editor leaves a board they changed, or after THUMB_IDLE_MS idle; "Refresh
// thumbnail" and the list's healing call it too. It is synchronous, so it
// still runs while the tab closes (pagehide): toDataURL, not toBlob.
import { renderThumbnail } from './png.js';
import { readLightTokens } from './canvas/tokens.js';
import { drawnBox } from './canvas/scene.js';
import { arrowGeometry } from './canvas/draw/arrow.js';
import { makeLayoutCache } from './text/layout.js';
import {
  THUMB_QUALITY, THUMB_QUALITIES, THUMB_W, THUMB_H, THUMB_SMALL_W, THUMB_SMALL_H, MAX_THUMB_BYTES,
} from './limits.js';

// The canvas as base64 WebP, or JPEG where the browser cannot make WebP
// (toDataURL then gives a PNG). {image, url}, or null when it can make neither.
export function encodeNow(canvas, quality = THUMB_QUALITY) {
  for (const type of ['image/webp', 'image/jpeg']) {
    let url = '';
    try {
      url = canvas.toDataURL(type, quality);
    } catch {
      url = '';
    }
    if (url.startsWith(`data:${type};base64,`)) return { image: url.slice(url.indexOf(',') + 1), url };
  }
  return null;
}

// The bytes a base64 string stands for.
export function base64Bytes(b64) {
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

// The size steps (issue #173): drawAt(width, height) gives a canvas (or null
// for an empty board); each quality of THUMB_QUALITIES is tried at 480x270,
// then at 320x180, and the first image within MAX_THUMB_BYTES is taken.
// {image, url, width, height}; {image: '', url: null} for an empty board;
// null when the browser cannot encode, or when nothing fits even at the end.
export function encodeSteps(drawAt) {
  for (const [w, h] of [[THUMB_W, THUMB_H], [THUMB_SMALL_W, THUMB_SMALL_H]]) {
    const canvas = drawAt(w, h);
    if (!canvas) return { image: '', url: null };
    for (const q of THUMB_QUALITIES) {
      const out = encodeNow(canvas, q);
      if (!out) return null;
      if (base64Bytes(out.image) <= MAX_THUMB_BYTES) return { ...out, width: w, height: h };
    }
  }
  return null;
}

// The picture of `els` with the light theme's tokens: {image, url, width,
// height}, with image '' and url null for an empty board (the save clears the
// picture), or null when the browser could not draw or encode it.
export function thumbImage(els, t) {
  const tokens = readLightTokens();
  const measureCtx = document.createElement('canvas').getContext('2d');
  const layout = makeLayoutCache((font) => (s) => { measureCtx.font = font; return measureCtx.measureText(s).width; });
  const byId = new Map(els.map((el) => [el.id, el]));
  const box = (el) => drawnBox(el, layout, tokens);
  const boxOf = (id) => { const el = byId.get(id); return el && el.type !== 'arrow' ? box(el) : null; };
  const authorLabel = (el) => (el.author_via === 'pana'
    ? el.author_pana || t('who.pana', { name: el.author_name || t('who.someone') }) : el.author_name);
  const opts = {
    tokens, layout, authorLabel, placeholder: '',
    arrowGeo: (el) => arrowGeometry(el, boxOf, layout, tokens), drawnBox: box,
  };
  try {
    return encodeSteps((w, h) => renderThumbnail(els, opts, w, h)?.canvas || null);
  } catch {
    return null;
  }
}
