// The text object of an element (pizarra-backend.md, section 6): {s, marks}.
// Step 3 writes plain text only; bold, lists and links come in step 4, and a
// text that carries marks keeps them until its string changes.
import { MAX_TEXT } from '../limits.js';

export const EMPTY = Object.freeze({ s: '', marks: [] });

export function textOf(text) {
  return text && typeof text.s === 'string' ? text.s : '';
}

export function plain(s) {
  return { s: String(s ?? '').slice(0, MAX_TEXT), marks: [] };
}
