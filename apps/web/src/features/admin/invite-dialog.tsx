'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { DEFAULT_ROLE } from '@hey/shared-types';
import { inviteUserSchema } from '@hey/shared-validation';
import { MailPlus } from 'lucide-react';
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
import { useDepartments, useInviteUser, useRoles } from '@/features/people/api';

type Values = z.input<typeof inviteUserSchema>;

export function InviteDialog({ onInvited }: { onInvited?: (email: string) => void }) {
  const [open, setOpen] = useState(false);
  const departments = useDepartments();
  const roles = useRoles();
  const invite = useInviteUser();
  const defaultRoleId = roles.data?.find((r) => r.key === DEFAULT_ROLE)?.id ?? '';
  // Explicit state so the field never silently falls back to the first option (Super Admin).
  const [roleId, setRoleId] = useState('');
  const selectedRoleId = roleId || defaultRoleId;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values, unknown, z.output<typeof inviteUserSchema>>({
    resolver: zodResolver(inviteUserSchema),
    defaultValues: { email: '', name: '', designation: '', departmentId: null, roleIds: [] },
  });

  const onSubmit = handleSubmit(async (values) => {
    await invite.mutateAsync({
      ...values,
      designation: values.designation ?? undefined,
      departmentId: values.departmentId || null,
      roleIds: selectedRoleId ? [selectedRoleId] : undefined,
    });
    onInvited?.(values.email);
    reset();
    setRoleId('');
    setOpen(false);
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) invite.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <MailPlus /> Invite employee
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite an employee</DialogTitle>
          <DialogDescription>
            They receive an email link to set a password. Links expire after 7 days. Inviting a
            pending email again sends a fresh link.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-4">
          {invite.error ? <Alert>{mutationErrorMessage(invite.error)}</Alert> : null}
          <FormField id="invite-name" label="Full name" error={errors.name?.message}>
            {(field) => <Input {...field} autoFocus {...register('name')} />}
          </FormField>
          <FormField id="invite-email" label="Work email" error={errors.email?.message}>
            {(field) => <Input {...field} type="email" {...register('email')} />}
          </FormField>
          <FormField
            id="invite-designation"
            label="Designation"
            hint="Optional, e.g. Backend Engineer"
          >
            {(field) => <Input {...field} {...register('designation')} />}
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="invite-department" label="Department">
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
              id="invite-role"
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
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={invite.isPending}>
              {invite.isPending ? 'Sending…' : 'Send invitation'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
