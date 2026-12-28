import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ErrorState } from '@/components/states/states';
import { ChangePasswordForm } from '@/features/auth/change-password-form';
import { getSession } from '@/lib/session.server';

export const metadata: Metadata = { title: 'Change password' };

export default async function ChangePasswordPage() {
  const session = await getSession();
  if (session.status === 'anonymous') redirect('/login');
  if (session.status === 'unavailable') {
    return (
      <ErrorState
        title="Heyjinie PM is unavailable"
        description="The server could not be reached. Please try again in a moment."
      />
    );
  }
  if (!session.user.mustChangePassword) redirect('/dashboard');
  return <ChangePasswordForm />;
}
