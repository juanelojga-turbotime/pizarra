"""Error codes (whiteboard-backend.md, section 12).

Every failure is {"ok": false, "error": <code>, "detail": <English sentence>}
with exit 0. The GUI shows its own text for each code; a Pana reads the detail.
"""

CODES = (
    "no_caller", "not_member", "identity_mismatch", "not_manager", "not_in_people",
    "not_in_circle", "circle_unavailable", "role_refused", "admin_only", "owner_fixed",
    "board_in_trash", "not_found", "locked", "held", "vote_running", "no_vote",
    "no_votes_left", "not_votable", "not_in_group", "group_not_empty", "name_taken",
    "bad_input", "too_large", "limit_reached", "internal",
)


class Fail(Exception):
    """Raised by a call to answer with an error code."""

    def __init__(self, code, detail):
        if code not in CODES:
            raise ValueError("unknown error code: %s" % code)
        Exception.__init__(self, detail)
        self.code = code
        self.detail = detail

    def reply(self):
        return {"ok": False, "error": self.code, "detail": self.detail}


def internal():
    return {"ok": False, "error": "internal", "detail": "Something went wrong on the host."}


def check_text(value, what, max_chars, empty_ok=False):
    """Trim a name-like string and check it. Answers the trimmed string."""
    if not isinstance(value, str):
        raise Fail("bad_input", "%s must be a string." % what)
    value = value.strip()
    if not value and not empty_ok:
        raise Fail("bad_input", "%s must not be empty." % what)
    if len(value) > max_chars:
        raise Fail("too_large", "%s is longer than %d characters." % (what, max_chars))
    if any(ord(c) < 32 or ord(c) == 127 for c in value):
        raise Fail("bad_input", "%s has control characters." % what)
    return value
