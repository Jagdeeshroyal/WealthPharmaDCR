-- The app shows "Dr. " before every doctor name, so strip any prefix typed into the name itself.
UPDATE doctors SET name = trim(substr(name, 4)) WHERE name LIKE 'Dr.%' OR name LIKE 'Dr %';
UPDATE doctors SET name = trim(substr(name, 4)) WHERE name LIKE 'Dr.%' OR name LIKE 'Dr %';
