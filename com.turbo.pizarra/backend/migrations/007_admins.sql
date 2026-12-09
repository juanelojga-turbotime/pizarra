-- Several admins (issue #122, whiteboard-backend.md, section 4). 9 Dec 2026.
-- admin is 1 for a person on the People list whom an admin marked as admin,
-- else 0. The Host owner (TRICK_CALLER_ROLE=owner) is always an admin and has
-- no row here. Additive only: 0.14.x before this ignores the column, so a
-- rollback stays safe (the marked admins then lose their rights until the code
-- comes back).
ALTER TABLE people ADD COLUMN admin INTEGER NOT NULL DEFAULT 0;
