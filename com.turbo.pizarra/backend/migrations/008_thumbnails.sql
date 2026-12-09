-- Board thumbnails (issue #117, whiteboard-backend.md, section 4). 9 Dec 2026.
-- One small picture per board, drawn in a browser and sent with save_thumbnail.
-- Additive only: 0.15.x ignores the table after a rollback. ON DELETE CASCADE,
-- so housekeeping's final delete of a board (any version) removes its picture
-- with it, and never fails on the foreign key.

CREATE TABLE thumbnails (
  board_id      TEXT PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
  image         BLOB NOT NULL,         -- WebP or JPEG, at most MAX_THUMB_BYTES
  type          TEXT NOT NULL CHECK (type IN ('image/webp', 'image/jpeg')),
  board_version INTEGER NOT NULL,      -- the Board version the picture shows
  saved_at      INTEGER NOT NULL       -- unix seconds
);
