-- Set when an admin/manager chooses the password (new user or reset); the user must change it at next login.
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
