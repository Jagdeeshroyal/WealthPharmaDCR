-- Bulk doctor uploads from Excel. An employee's upload is reviewed as one request by the manager.
CREATE TABLE doctor_uploads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_name TEXT NOT NULL,
  doctor_count INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
ALTER TABLE doctors ADD COLUMN upload_id INTEGER REFERENCES doctor_uploads(id);
CREATE INDEX idx_doctors_upload ON doctors(upload_id);
