"""Every limit and default in one place (pizarra-backend.md, section 13).

gui/limits.js holds a copy of the values the browser needs; a test
(tests/gui/limits.test.js) checks that every name both files share has the same
value. Keep one `NAME = number` per line, so that test can read this file.
"""

# Boards and members
MAX_ELEMENTS = 5000          # live elements per board
MAX_MEMBERS = 100            # members per board, the admin not counted
MAX_PEOPLE = 1000            # people in the People list
MAX_NAME = 100               # board and section names, in characters
MAX_DISPLAY_NAME = 60        # display names, in characters
MAX_EMAIL = 254              # an email address, in characters

# Content
MAX_TEXT = 10000             # each text, label and table cell, in characters
MAX_TABLE_ROWS = 50
MAX_TABLE_COLS = 20

# Calls
MAX_CHANGES = 2000           # changes per sync call
MAX_FIELD_BYTES = 100000     # one event field or query parameter, encoded
MAX_ELEMENT_BYTES = 90000    # one element after a change, encoded
MAX_REPLY_BYTES = 1500000    # a pull, a sync, a get_board page, read_board_text
