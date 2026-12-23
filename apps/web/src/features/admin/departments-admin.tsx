'use client';

import type { DepartmentItem } from '@hey/shared-types';
import { Building2, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useDepartments, usePeoplePicker, useSaveDepartment } from '@/features/people/api';

export function DepartmentsAdmin() {
  const [showInactive, setShowInactive] = useState(false);
  const departments = useDepartments(showInactive);
  const save = useSaveDepartment();
  const [editing, setEditing] = useState<DepartmentItem | 'new' | null>(null);

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b p-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
          />
          Show deactivated
        </label>
        <Button className="ml-auto" onClick={() => setEditing('new')}>
          <Plus /> New department
        </Button>
      </div>
      {save.error && !editing ? (
        <Alert className="m-3">{mutationErrorMessage(save.error)}</Alert>
      ) : null}
      <QueryState query={departments}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No departments yet"
              description="Create departments to group employees."
            />
          ) : (
            <Table>
              <THead>
                <tr>
                  <TH>Department</TH>
                  <TH>Head</TH>
                  <TH>Members</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Actions</TH>
                </tr>
              </THead>
              <TBody>
                {list.map((d) => (
                  <TR key={d.id}>
                    <TD>
                      <p className="font-medium">{d.name}</p>
                      {d.description ? (
                        <p className="text-xs text-muted-foreground">{d.description}</p>
                      ) : null}
                    </TD>
                    <TD>{d.head?.name ?? '—'}</TD>
                    <TD className="tabular-nums">{d.memberCount}</TD>
                    <TD>
                      <Badge variant={d.isActive ? 'success' : 'outline'}>
                        {d.isActive ? 'Active' : 'Deactivated'}
                      </Badge>
                    </TD>
                    <TD className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditing(d)}
                          aria-label={`Edit ${d.name}`}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={save.isPending}
                          onClick={() => save.mutate({ id: d.id, isActive: !d.isActive })}
                        >
                          {d.isActive ? 'Deactivate' : 'Reactivate'}
                        </Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )
        }
      </QueryState>
      {editing ? (
        <DepartmentDialog
          department={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Card>
  );
}

function DepartmentDialog({
  department,
  onClose,
}: {
  department: DepartmentItem | null;
  onClose: () => void;
}) {
  const save = useSaveDepartment();
  const people = usePeoplePicker();
  const [name, setName] = useState(department?.name ?? '');
  const [description, setDescription] = useState(department?.description ?? '');
  const [headUserId, setHeadUserId] = useState(department?.head?.id ?? '');

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{department ? `Edit ${department.name}` : 'New department'}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(
              {
                id: department?.id,
                name,
                description: description || null,
                headUserId: headUserId || null,
              },
              { onSuccess: onClose },
            );
          }}
        >
          {save.error ? <Alert>{mutationErrorMessage(save.error)}</Alert> : null}
          <FormField id="dept-name" label="Name">
            {(f) => (
              <Input
                {...f}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                required
              />
            )}
          </FormField>
          <FormField id="dept-description" label="Description">
            {(f) => (
              <Textarea
                {...f}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            )}
          </FormField>
          <FormField id="dept-head" label="Department head">
            {(f) => (
              <Select {...f} value={headUserId} onChange={(e) => setHeadUserId(e.target.value)}>
                <option value="">None</option>
                {people.data?.items.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name || save.isPending}>
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
