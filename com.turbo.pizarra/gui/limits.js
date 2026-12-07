// Limits and default sizes (pizarra-frontend.md, section 3). The first group is a
// copy of backend/core/limits.py; tests/gui/limits.test.js checks the two agree.
// Keep one `export const NAME = number;` per line, so that test can read it.

// From backend/core/limits.py
export const MAX_ELEMENTS = 5000;
export const MAX_MEMBERS = 100;
export const MAX_PEOPLE = 1000;
export const MAX_NAME = 100;
export const MAX_DISPLAY_NAME = 60;
export const MAX_EMAIL = 254;
export const MAX_TEXT = 10000;
export const MAX_TABLE_ROWS = 50;
export const MAX_TABLE_COLS = 20;
export const MAX_CHANGES = 2000;
export const MAX_FIELD_BYTES = 100000;
export const MAX_ELEMENT_BYTES = 90000;
export const MAX_REPLY_BYTES = 1500000;

// The browser only
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 4;
export const ZOOM_STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
export const FIT_MARGIN = 64;       // screen pixels around the content when fitting
export const GRID_CELL = 512;       // board units per cell of the spatial index
export const DOT_SPACING = 24;      // board units between dots
export const DOT_MIN_PX = 8;        // closer than this on screen, every other dot is skipped
export const NARROW_PX = 600;       // below this width, a BottomSheet instead of a Dialog
