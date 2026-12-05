import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { homePath } from '@/lib/constants';

export default async function Home() {
  redirect(homePath(await requireUser()));
}
