-- Joining date drives the pro-rated Sick / Earned Leave quota for the joining year.
ALTER TABLE users ADD COLUMN joining_date TEXT;
UPDATE users SET joining_date = substr(created_at, 1, 10);
