import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { ErrorState } from '@/components/states/states';
import { getSession } from '@/lib/session.server';

/**
 * Every page in this group requires a signed-in user. The API remains the
 * authority on every request; this check only decides what to render.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getSession();

  if (session.status === 'anonymous') redirect('/login');
  if (session.status === 'authenticated' && session.user.mustChangePassword) {
    redirect('/change-password');
  }
  if (session.status === 'unavailable') {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <ErrorState
          title="Heyjinie PM is unavailable"
          description="The server could not be reached. Please try again in a moment."
        />
      </main>
    );
  }

  return <AppShell user={session.user}>{children}</AppShell>;
}
