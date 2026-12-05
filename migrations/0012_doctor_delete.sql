-- Deleted doctors are kept (past DCRs reference them) but hidden everywhere else.
ALTER TABLE doctors ADD COLUMN deleted_at TEXT;
ALTER TABLE doctors ADD COLUMN deleted_by INTEGER REFERENCES users(id);
