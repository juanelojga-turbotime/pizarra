-- Sharing with a Group is a shortcut (14 Dec 2026, Camila's feedback): "Who has access"
-- lists every person the Group brings, one by one, and each can be removed alone.
-- A row here takes that person's Group access to that board away; an own members
-- row (set_member) or a new Group on the board (set_board_group) clears it.
CREATE TABLE IF NOT EXISTS board_excluded (
  board_id  TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  PRIMARY KEY (board_id, person_id)
);
