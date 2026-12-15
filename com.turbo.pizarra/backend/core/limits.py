"""Every limit and default in one place (whiteboard-backend.md, section 13).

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

# Groups (issue #75)
MAX_GROUPS = 50              # Groups on the host
MAX_GROUP_PEOPLE = 200       # people in one Group
MAX_GROUP_NAME = 60          # a Group's name, in characters

# Content
MAX_TEXT = 10000             # each text, label and table cell, in UTF-16 units
MAX_TABLE_ROWS = 50
MAX_TABLE_COLS = 20

# Calls
MAX_CHANGES = 2000           # changes per sync call
MAX_FIELD_BYTES = 100000     # one event field or query parameter, encoded
MAX_ELEMENT_BYTES = 90000    # one element after a change, encoded
MAX_REPLY_BYTES = 1500000    # a pull, a sync, a get_board page, read_board_text
MAX_HOLDING = 1000           # ids in one person's holding
MAX_NOTE = 200               # a Pana's presence note, in characters
MAX_HREF = 2000              # a link's address, in characters
MAX_SIZE = 100000            # an element's w and h, in board units
MAX_POS = 10000000           # an element's x and y, plus or minus, in board units
MAX_ZKEY = 64                # a z key, in characters

# Board card thumbnails (issue #117)
MAX_THUMB_BYTES = 32768      # one thumbnail's image, before base64
THUMB_BATCH = 20             # boards in one get_thumbnails call

# Voting (section 10, "Voting")
MAX_PROMPT = 200             # a vote prompt, in characters
VOTES_EACH = 3               # votes per person unless the starter picks another number
MAX_VOTES_EACH = 20          # the most votes per person a round can give
VOTE_MINUTES = 3             # a round's time limit unless the starter picks another (0: none)
MAX_VOTE_MINUTES = 60        # the longest time limit a round can have, in minutes
MAX_PAST_VOTES = 50          # ended rounds a board keeps as past votes; start_vote deletes the oldest beyond (#216)
VOTE_GRACE_SECONDS = 10      # once everyone here used all their votes, the round ends this much later
VOTE_START_GRACE_SECONDS = 5  # after a round starts, sync still takes element changes this long (#169)

# Presence and the selection lock (section 9), in seconds
HOLD_SECONDS = 5             # a hold is fresh while its person was seen this recently
PRESENCE_SECONDS = 10        # people seen this recently are returned
NOTE_SECONDS = 5             # a Pana's note is kept this long after it was sent

# Housekeeping (section 14)
TRASH_DAYS = 15              # days a board stays in Trash before it is deleted for good
TOMBSTONE_SECONDS = 86400    # a deleted element's tombstone is kept this long
PRESENCE_FILE_SECONDS = 3600 # a presence file not written for this long is removed

# Defaults (section 7). The GUI has the same numbers; a test checks they match.
STICKY_W = 200               # a square sticky's width, in board units
STICKY_WIDE_W = 400          # a wide sticky's width
STICKY_MIN_H = 200           # a sticky's height before its text grows it
STICKY_PAD = 16              # space between a sticky's edge and its text
QUICK_ADD_GAP = 40           # space between a sticky and the one quick-add makes
SHAPE_W = 200                # a shape placed with a click, in board units
SHAPE_H = 200
SHAPE_MIN = 20               # the smallest side a drawn or resized shape keeps
SHAPE_PAD = 16               # space between a shape's text area and its text
TEXT_SMALL = 16              # the three text box sizes, in board units
TEXT_MEDIUM = 24
TEXT_LARGE = 40
LIST_INDENT = 24             # a list line's indent per level, in board units
SECTION_W = 600              # a section placed with a click, in board units
SECTION_H = 400
SECTION_MIN = 100            # the smallest side a drawn or resized section keeps
TABLE_ROWS = 3               # a new table's rows and columns
TABLE_COLS = 3
TABLE_COL_W = 160            # a new column's width, in board units
TABLE_COL_MIN = 40           # the narrowest a column can be resized to
TABLE_ROW_H = 36             # a row's height before its text grows it
TABLE_PAD = 8                # space between a cell's edge and its text
