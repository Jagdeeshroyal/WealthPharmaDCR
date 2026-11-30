-- Doctor profile: single name field plus medical shop, contact and business fields.
ALTER TABLE doctors ADD COLUMN name TEXT NOT NULL DEFAULT '';
UPDATE doctors SET name = trim(first_name || ' ' || last_name);
ALTER TABLE doctors DROP COLUMN first_name;
ALTER TABLE doctors DROP COLUMN last_name;
ALTER TABLE doctors ADD COLUMN medical_shop_name TEXT NOT NULL DEFAULT '';
ALTER TABLE doctors ADD COLUMN medical_shop_number TEXT;
ALTER TABLE doctors ADD COLUMN address TEXT;
ALTER TABLE doctors ADD COLUMN mobile TEXT;
ALTER TABLE doctors ADD COLUMN players TEXT;
ALTER TABLE doctors ADD COLUMN support_value REAL;
ALTER TABLE doctors ADD COLUMN visits INTEGER;
