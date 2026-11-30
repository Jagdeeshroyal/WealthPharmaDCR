-- Users sign in with a username instead of their email. Existing users get the part of their email before '@'.
ALTER TABLE users ADD COLUMN username TEXT;
UPDATE users SET username = lower(substr(email, 1, instr(email, '@') - 1));
CREATE UNIQUE INDEX idx_users_username ON users(username COLLATE NOCASE);
