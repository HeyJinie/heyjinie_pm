'use client';

import { createProjectSchema } from '@hey/shared-validation';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { mutationErrorMessage } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { usePeoplePicker } from '@/features/people/api';
import { useCurrentUser } from '@/lib/current-user';
import { useCreateProject } from './api';

export function ProjectCreateForm() {
  const router = useRouter();
  const me = useCurrentUser();
  const people = usePeoplePicker();
  const create = useCreateProject();
  const [error, setError] = useState<string | null>(null);
  const employees = people.data?.items ?? [];
  const defaultPersonId = employees.some((user) => user.id === me.id)
    ? me.id
    : (employees[0]?.id ?? '');

  async function onSubmit(formData: FormData) {
    setError(null);
    const parsed = createProjectSchema.safeParse({
      name: String(formData.get('name') ?? ''),
      key: String(formData.get('key') ?? ''),
      description: String(formData.get('description') ?? ''),
      ownerId: String(formData.get('ownerId') ?? ''),
      managerId: String(formData.get('managerId') ?? ''),
      startDate: String(formData.get('startDate') ?? '') || null,
      targetEndDate: String(formData.get('targetEndDate') ?? '') || null,
      priority: String(formData.get('priority') ?? 'MEDIUM'),
      status: String(formData.get('status') ?? 'PLANNING'),
      visibility: String(formData.get('visibility') ?? 'PRIVATE'),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the submitted fields.');
      return;
    }
    try {
      const project = await create.mutateAsync(parsed.data);
      router.push(`/projects/${project.key}`);
    } catch (err) {
      setError(mutationErrorMessage(err));
    }
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <form action={onSubmit} className="grid gap-4 md:grid-cols-2">
          {error ? (
            <div className="md:col-span-2">
              <Alert>{error}</Alert>
            </div>
          ) : null}
          <FormField id="name" label="Project name">
            {(f) => <Input {...f} name="name" required maxLength={200} />}
          </FormField>
          <FormField id="key" label="Project key" hint="2–10 letters or digits, e.g. HEY">
            {(f) => <Input {...f} name="key" required maxLength={10} className="uppercase" />}
          </FormField>
          <div className="md:col-span-2">
            <FormField id="description" label="Description">
              {(f) => <Textarea {...f} name="description" rows={4} />}
            </FormField>
          </div>
          <FormField id="ownerId" label="Owner">
            {(f) => (
              <Select
                {...f}
                key={`owner-${defaultPersonId}`}
                name="ownerId"
                defaultValue={defaultPersonId}
                required
              >
                {employees.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField id="managerId" label="Project manager">
            {(f) => (
              <Select
                {...f}
                key={`manager-${defaultPersonId}`}
                name="managerId"
                defaultValue={defaultPersonId}
                required
              >
                {employees.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField id="startDate" label="Start date">
            {(f) => <Input {...f} name="startDate" type="date" />}
          </FormField>
          <FormField id="targetEndDate" label="Target end date">
            {(f) => <Input {...f} name="targetEndDate" type="date" />}
          </FormField>
          <FormField id="priority" label="Priority">
            {(f) => (
              <Select {...f} name="priority" defaultValue="MEDIUM">
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </Select>
            )}
          </FormField>
          <FormField id="status" label="Status">
            {(f) => (
              <Select {...f} name="status" defaultValue="PLANNING">
                <option value="PLANNING">Planning</option>
                <option value="ACTIVE">Active</option>
                <option value="ON_HOLD">On hold</option>
                <option value="COMPLETED">Completed</option>
              </Select>
            )}
          </FormField>
          <FormField id="visibility" label="Visibility">
            {(f) => (
              <Select {...f} name="visibility" defaultValue="PRIVATE">
                <option value="PRIVATE">Private — members only</option>
                <option value="ORGANIZATION">
                  Organization — visible to people with project access
                </option>
              </Select>
            )}
          </FormField>
          <div className="md:col-span-2">
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? 'Creating…' : 'Create project'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
