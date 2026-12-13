-- Keep the revision after expiry or End so late commands cannot affect a new timer.
CREATE TABLE board_timers (
    board_id TEXT PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    ends_at REAL,
    paused_seconds REAL,
    CHECK (ends_at IS NULL OR paused_seconds IS NULL)
);
