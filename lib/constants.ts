export const MIN_DOCTORS = 6;
export const DCR_BACKDATE_DAYS = 7;
export const REPORT_MONTHS = 3;
export const LEAVE_TYPES = ['Casual Leave', 'Sick Leave', 'Earned Leave', 'Other'] as const;
/** Yearly quota (calendar year). Joiners get it pro-rated; unused days lapse. Other types are unlimited. */
export const LEAVE_QUOTA: Record<string, number> = { 'Sick Leave': 6, 'Earned Leave': 10 };
/** Minimum number of company holidays the admin must declare for each year. */
export const MANDATORY_HOLIDAYS = 10;
