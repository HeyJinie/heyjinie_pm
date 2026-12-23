'use client';

import type { PermissionItem, PermissionKey, RoleItem } from '@hey/shared-types';
import { Lock, Plus, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
  useCreateRole,
  usePermissionCatalogue,
  useRoles,
  useSetRolePermissions,
} from '@/features/people/api';
import { useCurrentUser } from '@/lib/current-user';
import { cn } from '@/lib/utils';

const CATEGORY_LABEL: Record<string, string> = {
  users: 'Users and access',
  organization: 'Organization',
  projects: 'Projects',
  tickets: 'Tickets',
  scrum: 'Scrum',
  time: 'Time tracking',
  reports: 'Reports',
  platform: 'Platform',
};

export function RolesAdmin() {
  const roles = useRoles();
  const catalogue = usePermissionCatalogue();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return (
    <QueryState query={roles}>
      {(list) => {
        const selected = list.find((r) => r.id === selectedId) ?? list[0];
        return (
          <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
            <Card className="h-fit">
              <div className="flex items-center justify-between border-b p-3">
                <p className="text-sm font-medium">Roles</p>
                <CreateRoleDialog onCreated={setSelectedId} />
              </div>
              <ul className="p-1" aria-label="Roles">
                {list.map((role) => (
                  <li key={role.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(role.id)}
                      aria-current={selected?.id === role.id ? 'true' : undefined}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-accent',
                        selected?.id === role.id && 'bg-accent font-medium',
                      )}
                    >
                      <span className="truncate">{role.name}</span>
                      <span className="text-xs text-muted-foreground">{role.userCount}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
            {selected ? (
              <QueryState query={catalogue}>
                {(permissions) => (
                  <RolePermissions
                    key={selected.id + selected.permissions.join()}
                    role={selected}
                    catalogue={permissions}
                  />
                )}
              </QueryState>
            ) : null}
          </div>
        );
      }}
    </QueryState>
  );
}

function RolePermissions({ role, catalogue }: { role: RoleItem; catalogue: PermissionItem[] }) {
  const me = useCurrentUser();
  const save = useSetRolePermissions(role.id);
  const [selected, setSelected] = useState<Set<PermissionKey>>(new Set(role.permissions));
  const [saved, setSaved] = useState(false);
  const locked = role.key === 'super_admin';
  const dirty =
    selected.size !== role.permissions.length || role.permissions.some((p) => !selected.has(p));
  const groups = useMemo(() => {
    const map = new Map<string, PermissionItem[]>();
    for (const item of catalogue) map.set(item.category, [...(map.get(item.category) ?? []), item]);
    return [...map.entries()];
  }, [catalogue]);

  const toggle = (key: PermissionKey) => {
    setSaved(false);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            {role.name}
            {role.isSystem ? <Badge variant="outline">System</Badge> : null}
          </CardTitle>
          <CardDescription>
            {role.description ?? 'Custom role.'} {role.userCount}{' '}
            {role.userCount === 1 ? 'person has' : 'people have'} this role.
          </CardDescription>
        </div>
        {!locked ? (
          <Button
            disabled={!dirty || save.isPending}
            onClick={() => save.mutate([...selected], { onSuccess: () => setSaved(true) })}
          >
            {save.isPending ? 'Saving…' : 'Save permissions'}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-5">
        {locked ? (
          <Alert variant="success">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="size-4" /> Super Admin always has every permission and cannot
              be edited.
            </span>
          </Alert>
        ) : (
          <p className="text-sm text-muted-foreground">
            <Lock className="mr-1 inline size-3.5" aria-hidden />
            You can only grant or remove permissions that you hold yourself.
          </p>
        )}
        {save.error ? <Alert>{mutationErrorMessage(save.error)}</Alert> : null}
        {saved ? (
          <Alert variant="success">Permissions saved. They apply on the next request.</Alert>
        ) : null}
        {groups.map(([category, items]) => (
          <fieldset key={category} className="space-y-2">
            <legend className="text-sm font-semibold">
              {CATEGORY_LABEL[category] ?? category}
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {items.map((item) => {
                const canTouch = !locked && me.permissions.includes(item.key);
                return (
                  <label
                    key={item.key}
                    className={cn(
                      'flex items-start gap-2 rounded-md border p-2.5 text-sm',
                      canTouch ? 'cursor-pointer hover:bg-accent/50' : 'opacity-60',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-primary"
                      checked={selected.has(item.key)}
                      disabled={!canTouch}
                      onChange={() => toggle(item.key)}
                    />
                    <span>
                      <span className="block">{item.description}</span>
                      <code className="text-xs text-muted-foreground">{item.key}</code>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </CardContent>
    </Card>
  );
}

function CreateRoleDialog({ onCreated }: { onCreated: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [description, setDescription] = useState('');
  const create = useCreateRole();
  const derivedKey =
    key ||
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) create.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Create role">
          <Plus />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create a role</DialogTitle>
          <DialogDescription>
            Start with no permissions, then choose them on the next screen.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(
              { name, key: derivedKey, description: description || null, permissions: [] },
              {
                onSuccess: (role) => {
                  onCreated(role.id);
                  setOpen(false);
                  setName('');
                  setKey('');
                  setDescription('');
                },
              },
            );
          }}
        >
          {create.error ? <Alert>{mutationErrorMessage(create.error)}</Alert> : null}
          <FormField id="role-name" label="Name">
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
          <FormField
            id="role-key"
            label="Key"
            hint={`Stable identifier. Will be: ${derivedKey || '…'}`}
          >
            {(f) => (
              <Input
                {...f}
                value={key}
                placeholder={derivedKey}
                onChange={(e) => setKey(e.target.value)}
              />
            )}
          </FormField>
          <FormField id="role-description" label="Description">
            {(f) => (
              <Input {...f} value={description} onChange={(e) => setDescription(e.target.value)} />
            )}
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name || create.isPending}>
              Create role
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
