-- Admins can carry a display title (e.g. "Director & CEO") shown instead of "Admin".
ALTER TABLE users ADD COLUMN title TEXT;
UPDATE users SET title = 'Director & CEO' WHERE is_admin = 1 AND lower(name) LIKE '%jagadeesh%royal%';
UPDATE users SET title = 'Managing Director' WHERE is_admin = 1 AND lower(name) LIKE '%rajini%';
-- System admin login: username WPASYSADMIN (case-insensitive). Only the PBKDF2 hash is stored here.
UPDATE users SET username = 'wpasysadmin', password_hash = 'pbkdf2$100000$e14b7b67c94d84df095246a4ee1543ae$6ca833123795cecc22f89bea9b62209e0c98c5dd0f170bb87cff75f07d67ab30' WHERE email = 'admin@wealthpharma.example';
