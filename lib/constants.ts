export const MIN_DOCTORS = 6;
export const DCR_BACKDATE_DAYS = 7;
/** Today's DCR opens at this hour (24h, business time zone); before it, today can't be filed. */
export const DCR_OPEN_HOUR = 15;
export const REPORT_MONTHS = 3;
/** Daily allowance (₹) for a DCR day at the base (headquarters) territory, and anywhere else. */
export const DA_BASE = 150;
export const DA_OUTSTATION = 165;
/** Daily allowance (₹), base or outstation: DSM (L2), and RSM to ZSM (L3+). */
export const DA_DSM = 250;
export const DA_MANAGER = 400;
/** Travel allowance (₹) per km. */
export const KM_RATE = 3.1;
/** Travel allowance (₹) per km for a DSM (L2). */
export const KM_RATE_DSM = 3.25;
/** Payslip PDFs are stored in the database, so keep them small. */
export const PAYSLIP_MAX_BYTES = 1024 * 1024;
export const LEAVE_TYPES = ['Casual Leave', 'Sick Leave'] as const;
/** Yearly quota (calendar year). Joiners get it pro-rated; unused days lapse. */
export const LEAVE_QUOTA: Record<string, number> = { 'Sick Leave': 6, 'Casual Leave': 10 };
/** Minimum number of company holidays the admin must declare for each year. */
export const MANDATORY_HOLIDAYS = 10;

/** Sales hierarchy, top to bottom. Level 1 is the field sales team; each layer above adds one. */
export const DESIGNATIONS = [
  { key: 'CEO', label: 'Director & CEO', level: 7 },
  { key: 'MD', label: 'Managing Director', level: 6 },
  { key: 'ZSM', label: 'Zonal Sales Manager', level: 5 },
  { key: 'SM', label: 'Sales Manager', level: 4 },
  { key: 'RSM', label: 'Regional Sales Manager', level: 3 },
  { key: 'DSM', label: 'District Sales Manager', level: 2 },
  { key: 'SSE', label: 'Senior Sales Executive', level: 1 },
  { key: 'SE', label: 'Sales Executive', level: 1 },
] as const;
export type Designation = (typeof DESIGNATIONS)[number]['key'];
export const designationOf = (key: string | null | undefined) => DESIGNATIONS.find((d) => d.key === key);

type Ranked = { is_admin: number; designation?: string | null };
/** Hierarchy level; the system admin (admin without a designation) sits above everyone. */
export function levelOf(u: Ranked): number {
  return designationOf(u.designation)?.level ?? (u.is_admin ? 99 : 0);
}

/** DCR is filed only up to L5 (ZSM). MD, CEO and the system admin don't file DCRs. */
export const DCR_MAX_LEVEL = 5;
export const filesDcr = (u: Ranked) => levelOf(u) <= DCR_MAX_LEVEL;
/** Territories, sub-territories and routes are managed from DSM (L2) up, and by any admin. */
export const managesTerritories = (u: Ranked) => levelOf(u) >= 2 || !!u.is_admin;
/** Landing page after login. */
export const homePath = (u: Ranked) => (filesDcr(u) ? '/dcr' : '/reports');

/** Role label shown in the UI. */
export function roleLabel(u: Ranked & { role: string; title?: string | null }): string {
  const d = designationOf(u.designation);
  if (d) return d.label;
  if (u.is_admin) return u.title || 'Admin';
  return u.role === 'MANAGER' ? 'Manager' : 'Employee';
}
