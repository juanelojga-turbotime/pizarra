-- Each person's screen language (9 Dec 2026). Set by a Pana with set_language,
-- from the language its boss chats in most. person_id is a people.id, or
-- 'admin' for the Host owner, who has no People row. No row: the screen
-- follows the browser, then English. Additive only: older releases ignore it.
CREATE TABLE languages (
  person_id TEXT PRIMARY KEY,
  lang      TEXT NOT NULL CHECK (lang IN ('en', 'es', 'pt')),
  set_at    INTEGER NOT NULL
);

-- When everyone on the board had used all their votes (9 Dec 2026). The round
-- then ends VOTE_GRACE_SECONDS later, so a last vote can still be moved; a
-- vote taken back clears it. NULL: not everyone has voted.
ALTER TABLE vote_rounds ADD COLUMN all_voted_at INTEGER;
