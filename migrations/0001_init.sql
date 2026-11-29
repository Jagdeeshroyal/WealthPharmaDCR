CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('EMPLOYEE','MANAGER')),
  manager_id INTEGER REFERENCES users(id),
  dcr_blocked INTEGER NOT NULL DEFAULT 0,
  blocked_at TEXT,
  unblocked_at TEXT,
  last_reminder_date TEXT,
  created_at TEXT NOT NULL DEFAULT (date('now'))
);
CREATE TABLE sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE towns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  district TEXT NOT NULL,
  state TEXT NOT NULL,
  pincode TEXT NOT NULL,
  distance_km REAL NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (name, pincode)
);
CREATE TABLE user_towns (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  town_id INTEGER NOT NULL REFERENCES towns(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, town_id)
);
CREATE TABLE doctors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  specialization TEXT NOT NULL,
  town_id INTEGER NOT NULL REFERENCES towns(id),
  dob TEXT,
  anniversary TEXT,
  status TEXT NOT NULL CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  approved_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE dcr (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  report_date TEXT NOT NULL,
  town_id INTEGER NOT NULL REFERENCES towns(id),
  submitted_at TEXT NOT NULL,
  UNIQUE (user_id, report_date)
);
CREATE TABLE dcr_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dcr_id INTEGER NOT NULL REFERENCES dcr(id) ON DELETE CASCADE,
  doctor_id INTEGER NOT NULL REFERENCES doctors(id),
  targeted_sale REAL NOT NULL,
  confirmed_sale REAL NOT NULL,
  reason TEXT
);
CREATE TABLE leaves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  leave_type TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  decided_by INTEGER REFERENCES users(id),
  decision_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE unblock_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  manager_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE email_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_addr TEXT NOT NULL,
  cc_addr TEXT,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_doctors_town ON doctors(town_id, status);
CREATE INDEX idx_dcr_user_date ON dcr(user_id, report_date);
CREATE INDEX idx_leaves_user ON leaves(user_id);
