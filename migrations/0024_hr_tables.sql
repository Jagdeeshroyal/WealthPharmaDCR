-- HR panel tables (employee records with salary, bank and appointment details). The HR panel creates them in this
-- same database; declared here too so payslips work on a fresh database. Same definitions as the HR panel.
CREATE TABLE IF NOT EXISTS hr_employees (id TEXT PRIMARY KEY, seq INTEGER NOT NULL UNIQUE, data TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS hr_settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
