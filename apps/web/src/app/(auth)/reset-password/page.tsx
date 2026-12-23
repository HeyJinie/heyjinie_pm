import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { SetPasswordForm } from '@/features/auth/set-password-form';

export const metadata: Metadata = { title: 'Reset password', referrer: 'no-referrer' };

type Props = { searchParams: Promise<{ token?: string | string[] }> };

export default async function ResetPasswordPage({ searchParams }: Props) {
  const { token } = await searchParams;
  const value = Array.isArray(token) ? token[0] : token;

  if (!value || !/^[A-Za-z0-9_-]{32,128}$/.test(value)) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">This link is not valid</h1>
        <p className="text-sm text-muted-foreground">
          Reset links are single-use and expire after 30 minutes.
        </p>
        <Button className="w-full" asChild>
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </div>
    );
  }

  return <SetPasswordForm mode="reset" token={value} />;
}
