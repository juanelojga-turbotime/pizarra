// Element ids and z keys (whiteboard-frontend.md, section 6; whiteboard-backend.md,
// section 6). No DOM here.
//
// Z keys follow the public "fractional indexing" scheme (David Greenspan, 2020),
// the same algorithm as backend/core/zkey.py; tests/gui/zkey_vectors.json keeps
// the two in step. Base-62 digits in ASCII order, an integer part whose length
// its first letter gives ("a0", "a1", ...), then a fraction with no trailing "0".
import { MAX_ZKEY } from './limits.js';

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

// 20 random characters of A-Za-z0-9_- (64 characters, so every one is equally likely).
export function newId(random = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  const bytes = random(20);
  let out = '';
  for (let i = 0; i < 20; i++) out += ID_CHARS[bytes[i] & 63];
  return out;
}

export const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const SMALLEST_INTEGER = 'A' + '0'.repeat(26);

function intLen(head) {
  if (head >= 'a' && head <= 'z') return head.charCodeAt(0) - 97 + 2;
  if (head >= 'A' && head <= 'Z') return 90 - head.charCodeAt(0) + 2;
  throw new Error(`bad z key head: ${head}`);
}

function intPart(key) {
  const n = intLen(key[0]);
  if (n > key.length) throw new Error(`z key too short: ${key}`);
  return key.slice(0, n);
}

export function validZ(key) {
  if (typeof key !== 'string' || !key || key.length > MAX_ZKEY) return false;
  for (const c of key) if (!DIGITS.includes(c)) return false;
  let integer;
  try { integer = intPart(key); } catch { return false; }
  if (integer === SMALLEST_INTEGER) return false;
  return !key.slice(integer.length).endsWith('0');
}

function check(key) {
  if (!validZ(key)) throw new Error(`not a z key: ${key}`);
}

function midpoint(a, b) {
  if (b !== null && a >= b) throw new Error(`${a} >= ${b}`);
  if (b !== null) {
    let n = 0;
    while (n < b.length && (a[n] || '0') === b[n]) n++;
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const da = a ? DIGITS.indexOf(a[0]) : 0;
  const db = b ? DIGITS.indexOf(b[0]) : DIGITS.length;
  if (db - da > 1) return DIGITS[Math.floor((da + db + 1) / 2)];
  if (b && b.length > 1) return b.slice(0, 1);
  return DIGITS[da] + midpoint(a.slice(1), null);
}

function increment(x) {
  const head = x[0];
  const digs = x.slice(1).split('');
  let carry = true;
  for (let i = digs.length - 1; carry && i >= 0; i--) {
    const d = DIGITS.indexOf(digs[i]) + 1;
    if (d === DIGITS.length) digs[i] = '0';
    else { digs[i] = DIGITS[d]; carry = false; }
  }
  if (!carry) return head + digs.join('');
  if (head === 'Z') return 'a0';
  if (head === 'z') return null;
  const h = String.fromCharCode(head.charCodeAt(0) + 1);
  if (h > 'a') digs.push('0'); else digs.pop();
  return h + digs.join('');
}

function decrement(x) {
  const head = x[0];
  const digs = x.slice(1).split('');
  let borrow = true;
  for (let i = digs.length - 1; borrow && i >= 0; i--) {
    const d = DIGITS.indexOf(digs[i]) - 1;
    if (d === -1) digs[i] = DIGITS[DIGITS.length - 1];
    else { digs[i] = DIGITS[d]; borrow = false; }
  }
  if (!borrow) return head + digs.join('');
  if (head === 'a') return 'Z' + DIGITS[DIGITS.length - 1];
  if (head === 'A') return null;
  const h = String.fromCharCode(head.charCodeAt(0) - 1);
  if (h < 'Z') digs.push(DIGITS[DIGITS.length - 1]); else digs.pop();
  return h + digs.join('');
}

// A key strictly between a and b; null means no bound on that side.
export function zBetween(a, b) {
  if (a !== null) check(a);
  if (b !== null) check(b);
  if (a !== null && b !== null && a >= b) throw new Error(`${a} >= ${b}`);
  if (a === null) {
    if (b === null) return 'a0';
    const ib = intPart(b);
    const fb = b.slice(ib.length);
    if (ib === SMALLEST_INTEGER) return ib + midpoint('', fb);
    if (ib < b) return ib;
    const res = decrement(ib);
    if (res === null) throw new Error(`no key below ${b}`);
    return res;
  }
  const ia = intPart(a);
  const fa = a.slice(ia.length);
  if (b === null) {
    const i = increment(ia);
    return i === null ? ia + midpoint(fa, null) : i;
  }
  const ib = intPart(b);
  const fb = b.slice(ib.length);
  if (ia === ib) return ia + midpoint(fa, fb);
  const i = increment(ia);
  if (i === null) throw new Error(`no key above ${a}`);
  if (i < b) return i;
  return ia + midpoint(fa, null);
}

export const zAbove = (top) => zBetween(top ?? null, null);
export const zBelow = (bottom) => zBetween(null, bottom ?? null);
