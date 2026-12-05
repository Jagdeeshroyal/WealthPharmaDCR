-- Joint-work DCRs: the copy filed for a manager is a DRAFT until that manager reviews and submits it.
-- Only SUBMITTED DCRs count in reports and compliance.
ALTER TABLE dcr ADD COLUMN status TEXT NOT NULL DEFAULT 'SUBMITTED';
ALTER TABLE dcr ADD COLUMN joint_from INTEGER REFERENCES users(id);
