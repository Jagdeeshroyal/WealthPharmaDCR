import { requireUser } from '@/lib/auth';
import { first } from '@/lib/db';
import { toDmy } from '@/lib/dates';
import { approvedDoctors, DOCTOR_COLUMNS } from '@/lib/doctors';
import { buildXlsx } from '@/lib/xlsx';

export const dynamic = 'force-dynamic';

/** Approved doctors as .xlsx, with the same territory/name filters as the Doctors page. */
export async function GET(req: Request) {
  await requireUser();
  const sp = new URL(req.url).searchParams;
  const town = await first<{ id: number; name: string }>('SELECT id, name FROM towns WHERE id = ?', Number(sp.get('town')) || 0);
  const search = (sp.get('q') ?? '').trim().slice(0, 120);
  const rows = await approvedDoctors(town?.id ?? null, search);

  const xlsx = buildXlsx('Doctors', DOCTOR_COLUMNS, rows.map((d) => [
    `Dr. ${d.name}`, d.specialization, d.medical_shop_name, d.medical_shop_number, d.town, d.address,
    d.mobile, toDmy(d.dob), toDmy(d.anniversary), d.players, d.support_value, d.visits,
  ]));

  const slug = [town?.name, search].filter(Boolean).join('-').replace(/[^\w-]+/g, '_');
  const filename = `doctors${slug ? `-${slug}` : ''}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  return new Response(xlsx, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
