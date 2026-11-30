export const MIN_DOCTORS = 6;
export const DCR_BACKDATE_DAYS = 7;
export const REPORT_MONTHS = 3;
export const LEAVE_TYPES = ['Casual Leave', 'Sick Leave', 'Earned Leave', 'Other'] as const;
/** Yearly quota (calendar year). Joiners get it pro-rated; unused days lapse. Other types are unlimited. */
export const LEAVE_QUOTA: Record<string, number> = { 'Sick Leave': 6, 'Earned Leave': 10 };
/** Minimum number of company holidays the admin must declare for each year. */
export const MANDATORY_HOLIDAYS = 10;

/** Sales hierarchy, top to bottom. Level 1 is the field sales team; each layer above adds one. */
export const DESIGNATIONS = [
  { key: 'CEO', label: 'Director & CEO', level: 6 },
  { key: 'MD', label: 'Managing Director', level: 5 },
  { key: 'RM', label: 'Regional Manager', level: 4 },
  { key: 'DSM', label: 'District Sales Manager', level: 3 },
  { key: 'MANAGER', label: 'Manager', level: 2 },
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

/** Role label shown in the UI. */
export function roleLabel(u: Ranked & { role: string; title?: string | null }): string {
  const d = designationOf(u.designation);
  if (d) return d.label;
  if (u.is_admin) return u.title || 'Admin';
  return u.role === 'MANAGER' ? 'Manager' : 'Employee';
}
