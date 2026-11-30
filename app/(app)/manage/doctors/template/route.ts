import { requireUser } from '@/lib/auth';
import { DOCTOR_COLUMNS } from '@/lib/doctors';
import { buildXlsx } from '@/lib/xlsx';

/** Empty upload template with the expected column headers. */
export async function GET() {
  await requireUser();
  return new Response(buildXlsx('Doctors', DOCTOR_COLUMNS, []), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="doctor-upload-template.xlsx"',
      'Cache-Control': 'no-store',
    },
  });
}
