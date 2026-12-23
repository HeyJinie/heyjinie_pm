'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { AuthUser } from '@hey/shared-types';
import { passwordSchema, PASSWORD_MIN_LENGTH } from '@hey/shared-validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api-client';
import { useApiFormErrors } from './use-api-form';

const schema = z
  .object({
    name: z.string().trim().max(200).optional(),
    password: passwordSchema,
    confirm: z.string(),
  })
  .refine((values) => values.password === values.confirm, {
    path: ['confirm'],
    message: 'Passwords do not match',
  });
type Values = z.input<typeof schema>;

/**
 * Shared by password reset and invitation acceptance: both set a new password
 * using a one-time token from an email link.
 */
export function SetPasswordForm({ mode, token }: { mode: 'reset' | 'invite'; token: string }) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', password: '', confirm: '' },
  });
  const { formError, setFormError, handleApiError } = useApiFormErrors(setError, [
    'name',
    'password',
  ]);

  const onSubmit = handleSubmit(async ({ name, password }) => {
    setFormError(null);
    try {
      if (mode === 'reset') {
        await apiRequest('/auth/reset-password', { method: 'POST', body: { token, password } });
        router.replace('/login?reset=1');
      } else {
        await apiRequest<{ user: AuthUser }>('/auth/accept-invitation', {
          method: 'POST',
          body: { token, password, ...(name ? { name } : {}) },
        });
        router.replace('/dashboard');
        router.refresh();
      }
    } catch (error) {
      handleApiError(error);
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">
          {mode === 'reset' ? 'Choose a new password' : 'Activate your account'}
        </h1>
        <p className="text-sm text-muted-foreground">
          {mode === 'reset'
            ? 'You will be signed out of all devices and can sign in with the new password.'
            : 'Set a password to finish joining your team.'}
        </p>
      </div>

      {formError ? (
        <Alert>
          {formError}{' '}
          {mode === 'reset' ? (
            <Link href="/forgot-password" className="underline">
              Request a new link
            </Link>
          ) : (
            'Ask your administrator for a new invitation.'
          )}
        </Alert>
      ) : null}

      {mode === 'invite' ? (
        <FormField
          id="name"
          label="Your name"
          hint="Optional. Leave empty to keep the name your admin entered."
          error={errors.name?.message}
        >
          {(field) => <Input {...field} autoComplete="name" autoFocus {...register('name')} />}
        </FormField>
      ) : null}

      <FormField
        id="password"
        label="New password"
        hint={`At least ${PASSWORD_MIN_LENGTH} characters. A short sentence works well.`}
        error={errors.password?.message}
      >
        {(field) => (
          <Input
            {...field}
            type="password"
            autoComplete="new-password"
            autoFocus={mode === 'reset'}
            {...register('password')}
          />
        )}
      </FormField>

      <FormField id="confirm" label="Confirm password" error={errors.confirm?.message}>
        {(field) => (
          <Input {...field} type="password" autoComplete="new-password" {...register('confirm')} />
        )}
      </FormField>

      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? 'Saving…' : mode === 'reset' ? 'Set new password' : 'Activate account'}
      </Button>
    </form>
  );
}
