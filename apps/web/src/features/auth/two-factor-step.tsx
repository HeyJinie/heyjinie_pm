'use client';

import type { AuthUser } from '@hey/shared-types';
import { ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { ApiError, apiRequest } from '@/lib/api-client';

/**
 * Second sign-in step when two-step sign-in is on (P1-10): a 6-digit code
 * from the authenticator app, or a one-time recovery code.
 */
export function TwoFactorStep({
  challengeToken,
  onSignedIn,
  onCancel,
}: {
  challengeToken: string;
  onSignedIn: (user: AuthUser) => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/auth/2fa/verify', {
        method: 'POST',
        body: { challengeToken, code },
      });
      onSignedIn(res.data.user);
    } catch (err) {
      setPending(false);
      setCode('');
      setError(
        err instanceof ApiError
          ? err.status === 429
            ? 'Too many attempts. Wait a minute, then sign in again.'
            : 'That code did not work. Check it and try again, or sign in again.'
          : 'Could not reach the server. Check your connection and try again.',
      );
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-4">
      <div className="space-y-1">
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <ShieldCheck className="size-5 text-primary" aria-hidden /> Two-step sign-in
        </h1>
        <p className="text-sm text-muted-foreground">
          {useRecovery
            ? 'Enter one of the recovery codes you saved. Each code works once.'
            : 'Enter the 6-digit code from your authenticator app.'}
        </p>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      <FormField id="two-factor-code" label={useRecovery ? 'Recovery code' : 'Code'}>
        {(field) => (
          <Input
            {...field}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoFocus
            autoComplete="one-time-code"
            inputMode={useRecovery ? 'text' : 'numeric'}
            placeholder={useRecovery ? 'abcde-fghij' : '123456'}
            maxLength={20}
          />
        )}
      </FormField>
      <Button type="submit" className="w-full" disabled={pending || code.trim().length < 6}>
        {pending ? 'Checking…' : 'Verify and sign in'}
      </Button>
      <div className="flex justify-between text-sm">
        <button
          type="button"
          className="text-primary underline-offset-4 hover:underline"
          onClick={() => {
            setUseRecovery((v) => !v);
            setCode('');
            setError(null);
          }}
        >
          {useRecovery ? 'Use the authenticator app' : 'Use a recovery code'}
        </button>
        <button type="button" className="text-muted-foreground hover:underline" onClick={onCancel}>
          Back to sign in
        </button>
      </div>
    </form>
  );
}
