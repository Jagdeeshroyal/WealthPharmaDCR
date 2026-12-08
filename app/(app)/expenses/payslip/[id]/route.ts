import { requireUser } from '@/lib/auth';
import { first } from '@/lib/db';
import { visibleMonths } from '@/lib/expenses';

export const dynamic = 'force-dynamic';

/** Payslip PDF: the employee's own (current month and the last 3), or any for an admin. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const months = visibleMonths();
  const row = await first<{ file_name: string; content: ArrayBuffer | number[] }>(
    'SELECT file_name, content FROM payslips WHERE id = ? AND (? = 1 OR (user_id = ? AND month >= ?))',
    Number((await params).id) || 0, user.is_admin ? 1 : 0, user.id, months[months.length - 1]);
  if (!row) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(row.content), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${row.file_name.replace(/"/g, '')}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
