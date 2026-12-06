'use client';

import { useRouter } from 'next/navigation';
import ChangePasswordForm from '../(app)/profile/ChangePasswordForm';

export default function ForcedChangeForm() {
  const router = useRouter();
  return <ChangePasswordForm onDone={() => router.replace('/')} />;
}
