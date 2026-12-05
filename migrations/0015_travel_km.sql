-- Travel km. A sub-territory is a town with parent_town_id = its territory (doctors can belong to either).
-- A DCR picks one territory and any of its sub-territories; the day's round-trip km is looked up in route_distances
-- by route_key = '<territory id>|<sorted sub-territory ids>'. Routes are entered in advance (Manage → Routes).
-- Territory only with no route = 2 x towns.distance_km. An unknown combination is claimed by the user (PENDING);
-- the manager's approval saves it to route_distances.
ALTER TABLE towns ADD COLUMN parent_town_id INTEGER REFERENCES towns(id);
CREATE TABLE route_distances (
  route_key TEXT PRIMARY KEY,
  territory_id INTEGER NOT NULL REFERENCES towns(id),
  round_trip_km REAL NOT NULL,
  approved_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE dcr_sub_territories (
  dcr_id INTEGER NOT NULL REFERENCES dcr(id) ON DELETE CASCADE,
  town_id INTEGER NOT NULL REFERENCES towns(id),
  PRIMARY KEY (dcr_id, town_id)
);
ALTER TABLE dcr ADD COLUMN route_key TEXT;
ALTER TABLE dcr ADD COLUMN travel_km REAL;
ALTER TABLE dcr ADD COLUMN km_status TEXT;
ALTER TABLE dcr ADD COLUMN km_decided_by INTEGER REFERENCES users(id);
CREATE INDEX idx_dcr_km_status ON dcr(km_status);
CREATE INDEX idx_towns_parent ON towns(parent_town_id);
