import { runDailyCompliance } from '@/lib/compliance';
import { setting } from '@/lib/db';

// Called daily by the Worker's cron trigger (worker.ts). Locally: npm run cron:local
export async function POST(req: Request) {
  const secret = await setting('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return new Response('Forbidden', { status: 403 });
  return Response.json(await runDailyCompliance());
}
