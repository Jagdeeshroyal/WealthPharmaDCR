// Doctor field rules shared by the browser (Excel upload preview) and the server.

export interface DoctorInput {
  name: string; specialization: string; medicalShopName: string; medicalShopNumber?: string; townId: number;
  address?: string; mobile?: string; dob?: string; anniversary?: string; players?: string; supportValue?: string; visits?: string;
}

export interface CleanDoctor {
  name: string; specialization: string; shop: string; shopNumber: string | null; townId: number; address: string | null;
  mobile: string | null; dob: string | null; anniversary: string | null; players: string | null; supportValue: number | null; visits: number | null;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '');
const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s);

/** Strips a typed "Dr." prefix — the app shows "Dr. " before every name. */
export const stripDr = (s: string) => s.replace(/^(?:dr\s*\.\s*|dr\s+)+/i, '').trim();

/** Validates one doctor. Returns the cleaned record, or every problem found. */
export function checkDoctor(input: DoctorInput, opts: { today: string; townIds: Set<number> }):
  { ok: true; doctor: CleanDoctor } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const name = stripDr(str(input.name, 120)), specialization = str(input.specialization, 120), shop = str(input.medicalShopName, 120);
  if (!name) errors.push('Doctor name is required.');
  if (!specialization) errors.push('Speciality is required.');
  if (!shop) errors.push('Medical shop name is required.');
  if (!input.townId || !opts.townIds.has(input.townId)) errors.push('Select a valid territory.');

  const dob = str(input.dob, 20), ann = str(input.anniversary, 20);
  if (dob && !isYmd(dob)) errors.push('Date of birth must be a valid DD/MM/YYYY date.');
  else if (dob && (dob > opts.today || dob < '1900-01-01')) errors.push("Date of birth can't be in the future.");
  if (ann && !isYmd(ann)) errors.push('Marriage date must be a valid DD/MM/YYYY date.');
  else if (ann && (ann > opts.today || ann < '1900-01-01')) errors.push("Marriage date can't be in the future.");
  if (dob && ann && isYmd(dob) && isYmd(ann) && ann < dob) errors.push('Marriage date must be after date of birth.');

  const mobile = str(input.mobile, 20);
  if (mobile && !/^\+?[\d\s-]{7,20}$/.test(mobile)) errors.push('Mobile number is not valid.');
  const supportRaw = str(input.supportValue, 20), visitsRaw = str(input.visits, 10);
  const supportValue = supportRaw ? Number(supportRaw.replace(/[₹,\s]/g, '')) : null, visits = visitsRaw ? Number(visitsRaw) : null;
  if (supportValue !== null && !(Number.isFinite(supportValue) && supportValue >= 0)) errors.push('Support value must be a positive number.');
  if (visits !== null && !(Number.isInteger(visits) && visits >= 0)) errors.push('Visits must be a whole number.');
  if (errors.length) return { ok: false, errors };

  const players = [...new Set(str(input.players, 1000).split(',').map((p) => p.trim()).filter(Boolean))].join(', ');
  return {
    ok: true,
    doctor: {
      name, specialization, shop, shopNumber: str(input.medicalShopNumber, 40) || null, townId: input.townId,
      address: str(input.address, 500) || null, mobile: mobile || null, dob: dob || null, anniversary: ann || null,
      players: players || null, supportValue, visits,
    },
  };
}

/** Identity used for duplicate checks: same doctor name + medical shop + territory (ignores "Dr.", case and extra spaces). */
export const doctorKey = (name: string, shop: string, townId: number) =>
  [stripDr(name), shop.trim(), String(townId)].map((s) => s.toLowerCase().replace(/\s+/g, ' ')).join('|');

/** Upload limit per file. */
export const MAX_UPLOAD_ROWS = 500;
