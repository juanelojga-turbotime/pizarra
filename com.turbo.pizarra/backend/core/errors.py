"""Error codes (pizarra-backend.md, section 12).

Every failure is {"ok": false, "error": <code>, "detail": <English sentence>}
with exit 0. The GUI shows its own text for each code; a Pana reads the detail.
"""

CODES = (
    "no_caller", "not_member", "identity_mismatch", "role_refused", "host_only",
    "board_in_trash", "not_found", "locked", "text_locked", "bad_input",
    "too_large", "limit_reached", "internal",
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
