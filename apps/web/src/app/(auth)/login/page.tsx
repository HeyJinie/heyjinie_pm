import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/features/auth/login-form';
import { safeNextPath } from '@/lib/redirects';
import { getSession } from '@/lib/session.server';

export const metadata: Metadata = { title: 'Sign in' };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LoginPage({ searchParams }: Props) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const session = await getSession();
  if (session.status === 'authenticated') {
    redirect(session.user.mustChangePassword ? '/change-password' : next);
  }

  const notice =
    params.reset === '1'
      ? 'Your password was changed. Sign in with the new password.'
      : params.signedOut === '1'
        ? 'You have been signed out.'
        : undefined;

  return <LoginForm next={next} notice={notice} />;
}
