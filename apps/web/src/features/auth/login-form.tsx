'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { AuthUser, LoginResponse, QuickLoginUser } from '@hey/shared-types';
import { loginSchema } from '@hey/shared-validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api-client';
import { TwoFactorStep } from './two-factor-step';
import { useApiFormErrors } from './use-api-form';

type LoginValues = z.input<typeof loginSchema>;

export function LoginForm({ next, notice }: { next: string; notice?: string }) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues, unknown, z.output<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const { formError, setFormError, handleApiError } = useApiFormErrors(setError, [
    'email',
    'password',
  ]);
  const [quickUsers, setQuickUsers] = useState<QuickLoginUser[]>([]);
  const [quickEmail, setQuickEmail] = useState<string | null>(null);
  // Set when the password was right but two-step sign-in is on (P1-10).
  const [challengeToken, setChallengeToken] = useState<string | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    void apiRequest<QuickLoginUser[]>('/auth/quick-login-users')
      .then((res) => setQuickUsers(res.data))
      .catch(() => setQuickUsers([]));
  }, []);

  const finishLogin = (user: AuthUser) => {
    router.replace(user.mustChangePassword ? '/change-password' : next);
    router.refresh();
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const res = await apiRequest<LoginResponse>('/auth/login', { method: 'POST', body: values });
      if ('twoFactorRequired' in res.data) {
        setChallengeToken(res.data.challengeToken);
        return;
      }
      finishLogin(res.data.user);
    } catch (error) {
      handleApiError(error);
    }
  });

  async function quickLogin(email: string) {
    setFormError(null);
    setQuickEmail(email);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/auth/quick-login', {
        method: 'POST',
        body: { email },
      });
      finishLogin(res.data.user);
    } catch (error) {
      handleApiError(error);
      setQuickEmail(null);
    }
  }

  if (challengeToken) {
    return (
      <TwoFactorStep
        challengeToken={challengeToken}
        onSignedIn={finishLogin}
        onCancel={() => setChallengeToken(null)}
      />
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Sign in</h1>
        <p className="text-sm text-muted-foreground">Use your work email and password.</p>
      </div>

      {notice ? <Alert variant="success">{notice}</Alert> : null}
      {formError ? <Alert>{formError}</Alert> : null}

      <FormField id="email" label="Email" error={errors.email?.message}>
        {(field) => (
          <Input {...field} type="email" autoComplete="username" autoFocus {...register('email')} />
        )}
      </FormField>

      <FormField id="password" label="Password" error={errors.password?.message}>
        {(field) => (
          <Input
            {...field}
            type="password"
            autoComplete="current-password"
            {...register('password')}
          />
        )}
      </FormField>

      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? 'Signing in…' : 'Sign in'}
      </Button>

      <p className="text-center text-sm">
        <Link href="/forgot-password" className="text-primary underline-offset-4 hover:underline">
          Forgot your password?
        </Link>
      </p>

      {quickUsers.length > 0 ? (
        <div className="space-y-2 border-t pt-4">
          <p className="text-sm font-medium">Quick login for testing</p>
          <p className="text-xs text-muted-foreground">
            Local only. Choose any account to sign in without typing a password.
          </p>
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {quickUsers.map((user) => {
              const canSignIn = user.status === 'ACTIVE';
              return (
                <li key={user.id}>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto w-full justify-start px-3 py-2 text-left"
                    disabled={!canSignIn || isSubmitting || quickEmail !== null}
                    onClick={() => void quickLogin(user.email)}
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium">{user.name}</span>
                      <span className="truncate text-xs font-normal text-muted-foreground">
                        {user.email}
                        {user.roles.length ? ` · ${user.roles.join(', ')}` : ''}
                        {user.status !== 'ACTIVE' ? ` · ${user.status.toLowerCase()}` : ''}
                        {quickEmail === user.email ? ' · Signing in…' : ''}
                      </span>
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </form>
  );
}
