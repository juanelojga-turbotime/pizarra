"""Z keys: the layer order of elements (whiteboard-backend.md, section 6).

A z key is a string; elements are drawn in plain string order. Keys follow the
public "fractional indexing" scheme (David Greenspan, 2020): base-62 digits in
ASCII order (0-9, A-Z, a-z), an integer part whose length the first letter
gives ("a0", "a1", ... "b10", ...), then an optional fraction without a
trailing "0". A key above the top grows by about one character per 62^n
steps, so a board where every new sticky goes on top keeps short keys.

gui/ids.js has the same algorithm; tests/gui/zkey_vectors.json keeps both in step.
"""
from core import limits

DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
_INDEX = {c: i for i, c in enumerate(DIGITS)}
SMALLEST_INTEGER = "A" + "0" * 26
FIRST = "a0"


def _int_len(head):
    if "a" <= head <= "z":
        return ord(head) - ord("a") + 2
    if "A" <= head <= "Z":
        return ord("Z") - ord(head) + 2
    raise ValueError("bad z key head: %r" % head)


def _int_part(key):
    n = _int_len(key[0])
    if n > len(key):
        raise ValueError("z key too short: %r" % key)
    return key[:n]


def valid(key):
    """True if key is a well-formed z key within the length limit."""
    if not isinstance(key, str) or not key or len(key) > limits.MAX_ZKEY:
        return False
    if any(c not in _INDEX for c in key):
        return False
    try:
        integer = _int_part(key)
    except ValueError:
        return False
    if integer == SMALLEST_INTEGER:
        return False
    return not key[len(integer):].endswith("0")


def _check(key):
    if not valid(key):
        raise ValueError("not a z key: %r" % (key,))


def _midpoint(a, b):
    """A fraction strictly between fractions a and b (b None means 1)."""
    if b is not None and a >= b:
        raise ValueError("%r >= %r" % (a, b))
    if b is not None:
        n = 0
        while n < len(b) and (a[n] if n < len(a) else "0") == b[n]:
            n += 1
        if n > 0:
            return b[:n] + _midpoint(a[n:], b[n:])
    da = _INDEX[a[0]] if a else 0
    db = _INDEX[b[0]] if b else len(DIGITS)
    if db - da > 1:
        return DIGITS[(da + db + 1) // 2]
    if b and len(b) > 1:
        return b[:1]
    return DIGITS[da] + _midpoint(a[1:], None)


def _increment(x):
    head, digs = x[0], list(x[1:])
    carry = True
    i = len(digs) - 1
    while carry and i >= 0:
        d = _INDEX[digs[i]] + 1
        if d == len(DIGITS):
            digs[i] = "0"
        else:
            digs[i] = DIGITS[d]
            carry = False
        i -= 1
    if not carry:
        return head + "".join(digs)
    if head == "Z":
        return "a0"
    if head == "z":
        return None
    h = chr(ord(head) + 1)
    if h > "a":
        digs.append("0")
    else:
        digs.pop()
    return h + "".join(digs)


def _decrement(x):
    head, digs = x[0], list(x[1:])
    borrow = True
    i = len(digs) - 1
    while borrow and i >= 0:
        d = _INDEX[digs[i]] - 1
        if d == -1:
            digs[i] = DIGITS[-1]
        else:
            digs[i] = DIGITS[d]
            borrow = False
        i -= 1
    if not borrow:
        return head + "".join(digs)
    if head == "a":
        return "Z" + DIGITS[-1]
    if head == "A":
        return None
    h = chr(ord(head) - 1)
    if h < "Z":
        digs.append(DIGITS[-1])
    else:
        digs.pop()
    return h + "".join(digs)


def between(a, b):
    """A key strictly between a and b. Either may be None: no bound on that side."""
    if a is not None:
        _check(a)
    if b is not None:
        _check(b)
    if a is not None and b is not None and a >= b:
        raise ValueError("%r >= %r" % (a, b))
    if a is None:
        if b is None:
            return FIRST
        ib = _int_part(b)
        fb = b[len(ib):]
        if ib == SMALLEST_INTEGER:
            return ib + _midpoint("", fb)
        if ib < b:
            return ib
        res = _decrement(ib)
        if res is None:
            raise ValueError("no key below %r" % b)
        return res
    ia = _int_part(a)
    fa = a[len(ia):]
    if b is None:
        i = _increment(ia)
        return ia + _midpoint(fa, None) if i is None else i
    ib = _int_part(b)
    fb = b[len(ib):]
    if ia == ib:
        return ia + _midpoint(fa, fb)
    i = _increment(ia)
    if i is None:
        raise ValueError("no key above %r" % a)
    if i < b:
        return i
    return ia + _midpoint(fa, None)


def above(top):
    """A key above top (None: an empty board)."""
    return between(top, None)


def below(bottom):
    """A key below bottom (None: an empty board)."""
    return between(None, bottom)
