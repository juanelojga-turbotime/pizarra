-- A board's Group always gets "can edit" (11 Dec 2026, Juan decided; whiteboard-backend.md, section 4).
-- There is no "can view" for a Group any more: every board's group_role becomes
-- editor, and create_board and set_board_group only ever store editor. The
-- column and its CHECK stay as they are, so a rollback to 0.16.x still reads it.

UPDATE boards SET group_role = 'editor';
