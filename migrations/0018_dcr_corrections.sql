-- A superior can correct a team member's submitted DCR for one day:
-- UNLOCK keeps the DCR and lets its owner edit and save it again (then it locks again);
-- DELETE removes the DCR so its owner files that day afresh (allowed even past the backdate window).
-- done_at is set when the owner saves (UNLOCK) or re-files (DELETE); an open row is one with done_at NULL.
CREATE TABLE dcr_corrections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  report_date TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('UNLOCK','DELETE')),
  reason TEXT NOT NULL,
  by_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  done_at TEXT
);
CREATE INDEX idx_dcr_corrections_open ON dcr_corrections(user_id, report_date, done_at);
