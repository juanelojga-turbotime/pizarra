// Limits and default sizes (whiteboard-frontend.md, section 3). The first group is a
// copy of backend/core/limits.py; tests/gui/limits.test.js checks the two agree.
// Keep one `export const NAME = number;` per line, so that test can read it.

// From backend/core/limits.py
export const MAX_ELEMENTS = 5000;
export const MAX_MEMBERS = 100;
export const MAX_PEOPLE = 1000;
export const MAX_NAME = 100;
export const MAX_DISPLAY_NAME = 60;
export const MAX_EMAIL = 254;
export const MAX_GROUPS = 50;
export const MAX_GROUP_PEOPLE = 200;
export const MAX_GROUP_NAME = 60;
export const MAX_ACCESS_NOTE = 200;
export const MAX_TEXT = 10000;
export const MAX_TABLE_ROWS = 50;
export const MAX_TABLE_COLS = 20;
export const MAX_CHANGES = 2000;
export const MAX_FIELD_BYTES = 100000;
export const MAX_ELEMENT_BYTES = 90000;
export const MAX_REPLY_BYTES = 1500000;
export const MAX_HOLDING = 1000;
export const MAX_NOTE = 200;
export const MAX_HREF = 2000;
export const MAX_SIZE = 100000;
export const MAX_POS = 10000000;
export const MAX_ZKEY = 64;
export const MAX_PROMPT = 200;
export const VOTES_EACH = 3;
export const MAX_VOTES_EACH = 20;
export const VOTE_MINUTES = 3;
export const MAX_VOTE_MINUTES = 60;
export const MAX_PAST_VOTES = 50; // ended rounds a board keeps as past votes (#216)
export const VOTE_GRACE_SECONDS = 10; // everyone here used all their votes: the round ends this much later
export const VOTE_START_GRACE_SECONDS = 5; // after a round starts, sync still takes element changes this long (#169)
export const HOLD_SECONDS = 5;
export const PRESENCE_SECONDS = 10;
export const NOTE_SECONDS = 5;
export const TRASH_DAYS = 15;
export const TOMBSTONE_SECONDS = 86400;
export const PRESENCE_FILE_SECONDS = 3600;
export const STICKY_W = 200;
export const STICKY_WIDE_W = 400;
export const STICKY_MIN_H = 200;
export const STICKY_PAD = 16;
export const QUICK_ADD_GAP = 40;
export const SHAPE_W = 200;
export const SHAPE_H = 200;
export const SHAPE_MIN = 20;
export const SHAPE_PAD = 16;
export const TEXT_SMALL = 16;
export const TEXT_MEDIUM = 24;
export const TEXT_LARGE = 40;
export const LIST_INDENT = 24;
export const SECTION_W = 600;
export const SECTION_H = 400;
export const SECTION_MIN = 100;
export const TABLE_ROWS = 3;
export const TABLE_COLS = 3;
export const TABLE_COL_W = 160;
export const TABLE_COL_MIN = 40;
export const TABLE_ROW_H = 36;
export const TABLE_PAD = 8;

// The browser only
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 4;
export const ZOOM_STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
export const FIT_MARGIN = 64;       // screen pixels around the content when fitting
export const PHONE_MIN_ZOOM = 0.5;  // a board opens on a phone at this zoom or closer, so text can be read
export const PHONE_MARGIN = 16;     // screen pixels around the content when a board opens on a phone
export const GRID_CELL = 512;       // board units per cell of the spatial index
export const DOT_SPACING = 24;      // board units between dots
export const DOT_MIN_PX = 8;        // closer than this on screen, every other dot is skipped
export const NARROW_PX = 600;       // below this width, a BottomSheet instead of a Dialog

// The sync loop (section 7)
export const BATCH_MS = 50;         // changes wait this long, then go in one sync
export const PULL_MS = 1000;        // idle pull while the tab is visible
export const PULL_HIDDEN_MS = 4000; // idle pull while the tab is hidden
export const HINT_MS = 250;         // data-changed pulls at most this often
export const BACKOFF_MS = [1000, 2000, 4000, 5000];
export const TEXT_SEND_MS = 1000;   // an open editor sends its text this often

// Drawing and tools (sections 9 and 10)
export const FAR_ZOOM = 0.3;        // below this zoom, stickies are drawn as plain boxes
export const STICKY_FONT = 16;      // sticky text size, board units
export const STICKY_LINE = 1.4;     // line height, times the font size
export const AUTHOR_FONT = 11;      // the author line, board units
export const HANDLE_PX = 6;         // hit tolerance and handle size, screen pixels
export const TEXT_FRAME_PX = 6;     // room between a text box's text and its selection frame, screen pixels (issue #43)
export const NUDGE_PX = 1;          // arrow keys, screen pixels; Shift for NUDGE_BIG_PX
export const NUDGE_BIG_PX = 10;
export const MAX_SELECT = 1000;     // one selection holds at most this many
export const GHOST_MS = 1500;       // a deleted element stays, shadowed with its editor's name, this long
export const GLOW_MS = 5000;        // an editor's frame and name stay this long after their last change

// Undo and clipboard (sections 12 and 13; step 8, proposed)
export const MAX_UNDO = 100;        // steps kept per open board
export const NUDGE_JOIN_MS = 1000;  // arrow-key nudges closer together than this are one undo step
export const PASTE_WAIT_MS = 150;   // Ctrl+V with no paste event after this long pastes from the in-memory clipboard
export const UNDO_HINT_MS = 2500;   // the hint after undo or redo ("Undo: paste, 3 elements") stays this long (#218)
export const UNDO_CONFLICT_MS = 8000; // the Toast that names who changed what undo left, with Show (#219)
export const UNDO_NAME_MAX = 40;    // characters of an element's text that Toast quotes

// Arrows (section 9, "Arrows"; step 5, proposed)
export const ARROW_GAP = 24;        // an elbow route leaves its element this far before turning, board units
export const ARROW_WIDTH = 2;       // the line, board units
export const ARROW_HEAD = 12;       // the arrowhead's length, board units
export const LABEL_FONT = 16;       // a label's text size, board units: as big as a shape's text (issue #43)
export const LABEL_PAD = 5;         // space around a label's text, board units
export const ATTACH_PX = 12;        // an end dropped this close to an element attaches to it, screen pixels
export const DOT_PX = 4;            // the radius of an anchor dot, screen pixels
export const DOT_SNAP_PX = 16;      // an end let go this close to a dot takes its side, screen pixels
export const ARROW_MIN_PX = 8;      // a shorter drag with the arrow tool makes no arrow, screen pixels
export const SNAP_PX = 6;           // a moved or resized box snaps to a line this close, screen pixels
export const SNAP_TOUCH_PX = 8;     // the same with a finger, screen pixels
export const SNAP_STICK_PX = 2;     // a snap holds this much longer before letting go (no jitter), screen pixels
export const SNAP_MAX_CANDIDATES = 300; // nearest elements a drag snaps to

// Sections (section 9; step 6, proposed)
export const SECTION_NAME_PX = 13;  // the name's text size, screen pixels at every zoom
export const SECTION_NAME_GAP_PX = 4; // between the name and the frame, screen pixels
export const SECTION_NAME_PAD_PX = 3; // around the name where a click reaches it, screen pixels
export const SECTION_PAD = 40;      // "Create section" leaves this much room around the selection, board units
export const LOCK_PX = 16;          // the lock badge on a selected locked element, screen pixels
// Tables (section 9, "Tables"; step 7, proposed)
export const TABLE_FONT = 14;       // cell text size, board units
export const STRIP_PX = 12;         // the row and column handles beside a selected table, screen pixels
export const STRIP_GAP_PX = 4;      // between the table and its handles, screen pixels
export const TABLE_PLUS_R = 11;     // the radius of a row or column plus, screen pixels: as big as the quick-add pluses (issue #43)
export const TABLE_PLUS_HIT_PX = 5; // a click this far outside a row or column plus still reaches it, screen pixels
export const COL_EDGE_PX = 5;       // a column line can be dragged this close to it, screen pixels
// Voting (section 10, "Voting mode"; step 10, proposed)
export const VOTE_HEART_R = 15;     // half the width of one of my hearts, screen pixels: 30 across, 34 with its white outline, at any zoom (#213)
export const VOTE_HEART_STEP = 20;  // between the centres of two of my hearts on one element: they overlap like a fan, screen pixels
export const VOTE_HEART_IN = 4;     // the first heart's centre this far inside the element's top-right corner, so it hangs over it like a sticker, screen pixels
export const VOTE_HEART_HIT = 5;    // a click this far outside a heart, inside the element, still takes the vote back, screen pixels
export const VOTE_POP_MS = 300;     // adding a vote: the heart pops (0 -> 1.3 -> 0.9 -> 1) and a burst of dots flies out (#213)
export const VOTE_POP_PEAK_MS = 120; // the pop reaches its biggest size this soon
export const VOTE_DROP_MS = 160;    // taking a vote back: the heart shrinks, drops a little and fades
export const VOTE_TOP = 3;          // the elements with the highest totals that are highlighted, ties included
export const VOTE_WARN_S = 10;      // a timed round's bar turns to the warning style for its last seconds (step 14)
// Export, phone and helps (sections 16 to 19; step 12, proposed)
export const EXPORT_MARGIN = 32;    // around what a PNG shows, board units
export const EXPORT_MAX_SIDE = 16384; // a PNG is made smaller to fit this many pixels on a side
export const EXPORT_MAX_PIXELS = 268000000; // and this many pixels in all
// Board card thumbnail (issue #116, spec #109; sharper for the grid, #173):
// the whole board fitted into 16:9, WebP or JPEG. Encoding tries each quality
// in THUMB_QUALITIES at THUMB_W x THUMB_H, then the same at THUMB_SMALL_W x
// THUMB_SMALL_H, and sends the first that fits in MAX_THUMB_BYTES.
export const THUMB_W = 480;
export const THUMB_H = 270;
export const THUMB_SMALL_W = 320;   // the fallback size for a busy board (#173)
export const THUMB_SMALL_H = 180;
export const THUMB_QUALITIES = [0.7, 0.55, 0.4, 0.25];
export const THUMB_QUALITY = THUMB_QUALITIES[0];
export const MAX_THUMB_BYTES = 32768; // the host refuses a bigger image (issue #117)
export const THUMB_BATCH = 20;      // boards in one get_thumbnails call
export const THUMB_IDLE_MS = 15000; // a browser that changed a board redraws its thumbnail after this long idle (issues #118, #175)
export const THUMB_HEAL_MAX = 3;    // out-of-date thumbnails the list redraws per visit (issue #175)
export const THUMB_RECENT_MS = 60000; // a board this tab drew this recently is not redrawn by the list (issue #175)
export const MIRROR_MAX = 300;      // the hidden list holds at most this many elements in view
export const MIRROR_MS = 333;       // and is brought up to date at most this often
