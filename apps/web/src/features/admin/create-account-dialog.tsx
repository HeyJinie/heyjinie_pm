'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { DEFAULT_ROLE, type CreatedAccount } from '@hey/shared-types';
import { createAccountSchema } from '@hey/shared-validation';
import { Copy, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { mutationErrorMessage } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useCreateAccount, useDepartments, useRoles } from '@/features/people/api';

type Values = z.input<typeof createAccountSchema>;

export function CreateAccountDialog() {
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<CreatedAccount | null>(null);
  const departments = useDepartments();
  const roles = useRoles();
  const create = useCreateAccount();
  const defaultRoleId = roles.data?.find((r) => r.key === DEFAULT_ROLE)?.id ?? '';
  // Explicit state so the field never silently falls back to the first option (Super Admin).
  const [roleId, setRoleId] = useState('');
  const selectedRoleId = roleId || defaultRoleId;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values, unknown, z.output<typeof createAccountSchema>>({
    resolver: zodResolver(createAccountSchema),
    defaultValues: { email: '', name: '', designation: '', departmentId: null, roleIds: [] },
  });

  const close = () => {
    setOpen(false);
    setCreated(null);
    create.reset();
    reset();
    setRoleId('');
  };

  const onSubmit = handleSubmit(async (values) => {
    const account = await create.mutateAsync({
      ...values,
      designation: values.designation ?? undefined,
      departmentId: values.departmentId || null,
      roleIds: selectedRoleId ? [selectedRoleId] : undefined,
    });
    setCreated(account);
    reset();
    setRoleId('');
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setOpen(true);
        else close();
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> Create account
        </Button>
      </DialogTrigger>
      <DialogContent>
        {created ? (
          <CredentialsPanel account={created} onDone={close} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Create an employee account</DialogTitle>
              <DialogDescription>
                Share the email and temporary password with the team member. They must choose a new
                password the first time they sign in.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-4">
              {create.error ? <Alert>{mutationErrorMessage(create.error)}</Alert> : null}
              <FormField id="create-name" label="Full name" error={errors.name?.message}>
                {(field) => <Input {...field} autoFocus {...register('name')} />}
              </FormField>
              <FormField id="create-email" label="Work email" error={errors.email?.message}>
                {(field) => <Input {...field} type="email" {...register('email')} />}
              </FormField>
              <FormField
                id="create-designation"
                label="Designation"
                hint="Optional, e.g. Backend Engineer"
              >
                {(field) => <Input {...field} {...register('designation')} />}
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField id="create-department" label="Department">
                  {(field) => (
                    <Select {...field} {...register('departmentId')}>
                      <option value="">None</option>
                      {departments.data?.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </FormField>
                <FormField
                  id="create-role"
                  label="Role"
                  hint="You can add more roles later."
                  error={errors.roleIds?.message}
                >
                  {(field) => (
                    <Select
                      {...field}
                      value={selectedRoleId}
                      onChange={(e) => setRoleId(e.target.value)}
                      disabled={!roles.data}
                    >
                      {roles.data?.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </FormField>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={close}>
                  Cancel
                </Button>
                <Button type="submit" disabled={create.isPending}>
                  {create.isPending ? 'Creating…' : 'Create account'}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CredentialsPanel({ account, onDone }: { account: CreatedAccount; onDone: () => void }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Share these login details</DialogTitle>
        <DialogDescription>
          The temporary password is shown once. {account.user.name} will be asked to change it after
          signing in.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <CopyField id="created-email" label="Email" value={account.user.email} />
        <CopyField
          id="created-password"
          label="Temporary password"
          value={account.temporaryPassword}
        />
      </div>
      <DialogFooter>
        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </>
  );
}

export function CopyField({ id, label, value }: { id: string; label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <FormField id={id} label={label}>
      {(field) => (
        <div className="flex gap-2">
          <Input {...field} readOnly value={value} className="font-mono" />
          <Button type="button" variant="outline" onClick={() => void copy()}>
            <Copy /> {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
      )}
    </FormField>
  );
}
