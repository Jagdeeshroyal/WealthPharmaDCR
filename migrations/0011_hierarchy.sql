-- Sales hierarchy: Director & CEO (L6) > Managing Director (L5) > Regional Manager (L4) > DSM (L3) > Manager (L2) > Senior Sales Executive / Sales Executive (L1).
-- The system admin (is_admin, no designation) sits outside the hierarchy and sees everyone.
ALTER TABLE users ADD COLUMN designation TEXT;
ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
UPDATE users SET designation = 'CEO', is_admin = 1, manager_id = NULL WHERE lower(name) LIKE '%jagadeesh%royal%';
UPDATE users SET designation = 'MD', is_admin = 1 WHERE lower(name) LIKE '%rajini%';
UPDATE users SET manager_id = (SELECT id FROM users WHERE designation = 'CEO' ORDER BY id LIMIT 1) WHERE designation = 'MD' AND EXISTS (SELECT 1 FROM users WHERE designation = 'CEO');
UPDATE users SET designation = 'MANAGER' WHERE designation IS NULL AND role = 'MANAGER' AND is_admin = 0;
UPDATE users SET designation = 'SE' WHERE designation IS NULL AND role = 'EMPLOYEE';
