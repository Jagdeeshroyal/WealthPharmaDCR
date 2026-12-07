-- A DCR can cover several territories in a day. dcr_territories lists every territory of a DCR;
-- dcr.town_id stays the primary one (the lowest id selected). route_key's first part lists all
-- territory ids sorted, e.g. '12,14|31,35' (single territory keys are unchanged: '12|31,35').
-- A multi-territory combination with no saved route is claimed by the user and approved as before.
CREATE TABLE dcr_territories (
  dcr_id INTEGER NOT NULL REFERENCES dcr(id) ON DELETE CASCADE,
  town_id INTEGER NOT NULL REFERENCES towns(id),
  PRIMARY KEY (dcr_id, town_id)
);
INSERT INTO dcr_territories (dcr_id, town_id) SELECT id, town_id FROM dcr;
