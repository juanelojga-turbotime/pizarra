"""Reading call inputs (whiteboard-backend.md, section 3, "Reading inputs").

Query parameters arrive raw in TRICK_PARAM_<KEY>; event fields arrive
JSON-encoded in TRICK_PAYLOAD_<KEY>. hot.py imports this module, so it uses no
`re`: ids are checked character by character.
"""
import json
import os

from core import limits
from core.errors import Fail

ID_CHARS = frozenset("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789")
ELEMENT_CHARS = ID_CHARS | frozenset("_-")


def _no_constant(name):
    raise ValueError("%s is not a number JSON allows" % name)


def loads(raw):
    """json.loads that refuses NaN and Infinity, which Python would accept."""
    return json.loads(raw, parse_constant=_no_constant)


def _size(value):
    return len(value.encode("utf-8", "surrogateescape"))


def param(name):
    """A query parameter, raw. A missing one is an empty string."""
    value = os.environ.get("TRICK_PARAM_" + name.upper(), "")
    if _size(value) > limits.MAX_FIELD_BYTES:
        raise Fail("too_large", "%s is too large." % name)
    return value


def payload(name):
    """An event field, JSON-decoded once. Every field the schema names is required."""
    raw = os.environ.get("TRICK_PAYLOAD_" + name.upper())
    if raw is None:
        raise Fail("bad_input", "%s is missing." % name)
    if _size(raw) > limits.MAX_FIELD_BYTES:
        raise Fail("too_large", "%s is too large." % name)
    try:
        return loads(raw)
    except ValueError:
        raise Fail("bad_input", "%s is not JSON." % name)


def is_board_id(value):
    return isinstance(value, str) and len(value) == 16 and all(c in ID_CHARS for c in value)


def is_element_id(value):
    return (isinstance(value, str) and 16 <= len(value) <= 32
            and all(c in ELEMENT_CHARS for c in value))


def board_id_of(value):
    if not is_board_id(value):
        raise Fail("bad_input", "board_id is not a board id.")
    return value


def person_id_of(value):
    if not is_board_id(value):  # a person id has the same shape as a board id
        raise Fail("bad_input", "person_id is not a person id.")
    return value


def version_of(value, what="since_version"):
    """A board version: an integer, 0 or more. A query sends it as a string."""
    if isinstance(value, str):
        if not value.isdigit() or len(value) > 18:
            raise Fail("bad_input", "%s is not a board version." % what)
        value = int(value)
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise Fail("bad_input", "%s is not a board version." % what)
    return value
