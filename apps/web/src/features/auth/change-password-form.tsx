'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordSchema, PASSWORD_MIN_LENGTH } from '@hey/shared-validation';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api-client';
import { useApiFormErrors } from './use-api-form';

const schema = changePasswordSchema
  .extend({ confirm: z.string() })
  .refine((values) => values.newPassword === values.confirm, {
    path: ['confirm'],
    message: 'Passwords do not match',
  });
type Values = z.input<typeof schema>;

export function ChangePasswordForm() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const { formError, setFormError, handleApiError } = useApiFormErrors(setError, [
    'currentPassword',
    'newPassword',
  ]);

  const onSubmit = handleSubmit(async ({ currentPassword, newPassword }) => {
    setFormError(null);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      router.replace('/dashboard');
      router.refresh();
    } catch (error) {
      handleApiError(error);
    }
  });

  async function signOut() {
    setSigningOut(true);
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Session may already be gone.
    }
    router.replace('/login?signedOut=1');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Choose a new password</h1>
        <p className="text-sm text-muted-foreground">
          Your administrator gave you a temporary password. Set your own password before using
          Heyjinie PM.
        </p>
      </div>

      {formError ? <Alert>{formError}</Alert> : null}

      <FormField
        id="currentPassword"
        label="Temporary password"
        error={errors.currentPassword?.message}
      >
        {(field) => (
          <Input
            {...field}
            type="password"
            autoComplete="current-password"
            autoFocus
            {...register('currentPassword')}
          />
        )}
      </FormField>

      <FormField
        id="newPassword"
        label="New password"
        hint={`At least ${PASSWORD_MIN_LENGTH} characters. A short sentence works well.`}
        error={errors.newPassword?.message}
      >
        {(field) => (
          <Input
            {...field}
            type="password"
            autoComplete="new-password"
            {...register('newPassword')}
          />
        )}
      </FormField>

      <FormField id="confirm" label="Confirm new password" error={errors.confirm?.message}>
        {(field) => (
          <Input {...field} type="password" autoComplete="new-password" {...register('confirm')} />
        )}
      </FormField>

      <Button type="submit" className="w-full" disabled={isSubmitting || signingOut}>
        {isSubmitting ? 'Saving…' : 'Save password'}
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="w-full"
        disabled={isSubmitting || signingOut}
        onClick={() => void signOut()}
      >
        {signingOut ? 'Signing out…' : 'Sign out'}
      </Button>
    </form>
  );
}
