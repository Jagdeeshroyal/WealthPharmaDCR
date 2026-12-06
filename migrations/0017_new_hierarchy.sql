-- New sales hierarchy: Director & CEO (L7) > Managing Director (L6) > Zonal Sales Manager (L5) > Sales Manager (L4)
-- > Regional Sales Manager (L3) > District Sales Manager (L2) > Senior Sales Executive / Sales Executive (L1).
-- The Manager layer is gone: existing Managers become DSMs; Regional Managers become Regional Sales Managers.
UPDATE users SET designation = 'DSM' WHERE designation = 'MANAGER';
UPDATE users SET designation = 'RSM' WHERE designation = 'RM';
