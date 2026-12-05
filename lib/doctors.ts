import 'server-only';
import { all } from './db';
import { stripDr } from './doctorRules';

export interface DocRow {
  id: number; name: string; specialization: string; medical_shop_name: string; medical_shop_number: string | null; town_id: number; town: string;
  address: string | null; mobile: string | null; dob: string | null; anniversary: string | null; players: string | null;
  support_value: number | null; visits: number | null; status: string; added_by: string;
}

export const DOCTOR_SELECT = `SELECT d.*, t.name AS town, u.name AS added_by FROM doctors d JOIN towns t ON t.id = d.town_id JOIN users u ON u.id = d.created_by`;

export { stripDr };

/** Approved doctors, optionally limited to a territory and a name search. */
export function approvedDoctors(townId: number | null, search: string): Promise<DocRow[]> {
  const like = `%${stripDr(search).replace(/[\\%_]/g, (c) => '\\' + c)}%`;
  return all<DocRow>(`${DOCTOR_SELECT} WHERE d.status = 'APPROVED' AND d.deleted_at IS NULL AND (? IS NULL OR d.town_id = ?) AND d.name LIKE ? ESCAPE '\\' ORDER BY t.name, d.name`, townId, townId, like);
}

/** Excel columns for doctor export — also the upload template, so an export can be re-uploaded. */
export const DOCTOR_COLUMNS = [
  { header: 'Doctor name', width: 24 }, { header: 'Speciality', width: 20 }, { header: 'Medical shop name', width: 24 },
  { header: 'Medical shop number', width: 18 }, { header: 'Territory', width: 16 }, { header: 'Address', width: 36 },
  { header: 'Mobile number', width: 16 }, { header: 'Date of birth', width: 14 }, { header: 'Marriage date', width: 14 },
  { header: 'Players', width: 30 }, { header: 'Support value', width: 14 }, { header: 'Visits', width: 8 },
];
