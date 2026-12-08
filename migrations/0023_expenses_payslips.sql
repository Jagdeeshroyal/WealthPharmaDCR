-- Monthly expenses: DA per DCR day (base or outstation) + travel km x rate. A manager above the employee
-- reviews the month, may change each day's amounts, and approves it; only then does the employee see it.
-- The approved figures are a snapshot: later rate or route changes don't alter an approved month.
CREATE TABLE expense_months (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  month TEXT NOT NULL,
  da_total REAL NOT NULL,
  travel_total REAL NOT NULL,
  total REAL NOT NULL,
  note TEXT,
  approved_by INTEGER NOT NULL REFERENCES users(id),
  approved_at TEXT NOT NULL,
  UNIQUE (user_id, month)
);
CREATE TABLE expense_days (
  month_id INTEGER NOT NULL REFERENCES expense_months(id) ON DELETE CASCADE,
  report_date TEXT NOT NULL,
  territories TEXT NOT NULL,
  at_base INTEGER NOT NULL,
  km REAL NOT NULL,
  calc_da REAL NOT NULL,
  calc_travel REAL NOT NULL,
  da REAL NOT NULL,
  travel REAL NOT NULL,
  PRIMARY KEY (month_id, report_date)
);
-- Payslip PDFs uploaded by an admin, one per employee per month (a new upload replaces the old one).
CREATE TABLE payslips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  month TEXT NOT NULL,
  file_name TEXT NOT NULL,
  content BLOB NOT NULL,
  size INTEGER NOT NULL,
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL,
  UNIQUE (user_id, month)
);
