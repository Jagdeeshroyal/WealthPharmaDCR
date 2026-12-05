-- Each employee's base (headquarters) territory. A DCR for the base territory alone counts 0 travel km.
ALTER TABLE users ADD COLUMN base_town_id INTEGER REFERENCES towns(id);
