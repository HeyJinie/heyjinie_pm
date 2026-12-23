'use client';

import type { OrganizationSettings } from '@hey/shared-types';
import { useState, type FormEvent } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useOrganization, useUpdateOrganization } from '@/features/people/api';
import { WEEKDAYS } from '@/features/people/format';
import { cn } from '@/lib/utils';

export function OrganizationSettingsView() {
  const organization = useOrganization();
  return (
    <QueryState query={organization}>
      {(data) => <SettingsForm key={data.id} org={data} />}
    </QueryState>
  );
}

function SettingsForm({ org }: { org: OrganizationSettings }) {
  const update = useUpdateOrganization();
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({
    name: org.name,
    timezone: org.timezone,
    locale: org.locale,
    workingDays: org.workingDays,
    workDayStart: org.workDayStart,
    workDayEnd: org.workDayEnd,
    dateFormat: org.dateFormat,
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: value }));
  };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await update.mutateAsync(form);
    setSaved(true);
  }

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Organization settings</CardTitle>
        <CardDescription>
          Defaults for everyone. Employees can have their own working days and hours. Slug:{' '}
          <code>{org.slug}</code>
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void onSubmit(e).catch(() => undefined)} className="space-y-4">
          {update.error ? <Alert>{mutationErrorMessage(update.error)}</Alert> : null}
          {saved ? <Alert variant="success">Settings saved.</Alert> : null}
          <fieldset disabled={update.isPending} className="grid gap-4 sm:grid-cols-2">
            <FormField id="org-name" label="Organization name">
              {(f) => (
                <Input
                  {...f}
                  value={form.name}
                  onChange={(e) => set('name', e.target.value)}
                  required
                />
              )}
            </FormField>
            <FormField id="org-timezone" label="Timezone" hint="IANA name, e.g. Asia/Karachi">
              {(f) => (
                <Input
                  {...f}
                  value={form.timezone}
                  onChange={(e) => set('timezone', e.target.value)}
                />
              )}
            </FormField>
            <FormField id="org-locale" label="Locale" hint="e.g. en or en-GB">
              {(f) => (
                <Input {...f} value={form.locale} onChange={(e) => set('locale', e.target.value)} />
              )}
            </FormField>
            <FormField id="org-date-format" label="Date format">
              {(f) => (
                <Select
                  {...f}
                  value={form.dateFormat}
                  onChange={(e) => set('dateFormat', e.target.value)}
                >
                  {['DD MMM YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'].map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {fmt}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
            <div className="space-y-1.5 sm:col-span-2">
              <p className="text-sm font-medium" id="org-days-label">
                Default working days
              </p>
              <div role="group" aria-labelledby="org-days-label" className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((day) => {
                  const on = form.workingDays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set(
                          'workingDays',
                          on
                            ? form.workingDays.filter((d) => d !== day.value)
                            : [...form.workingDays, day.value],
                        )
                      }
                      className={cn(
                        'h-8 rounded-md border px-3 text-sm',
                        on
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'bg-card hover:bg-accent',
                      )}
                    >
                      {day.short}
                    </button>
                  );
                })}
              </div>
            </div>
            <FormField id="org-start" label="Working day starts">
              {(f) => (
                <Input
                  {...f}
                  type="time"
                  value={form.workDayStart}
                  onChange={(e) => set('workDayStart', e.target.value)}
                />
              )}
            </FormField>
            <FormField id="org-end" label="Working day ends">
              {(f) => (
                <Input
                  {...f}
                  type="time"
                  value={form.workDayEnd}
                  onChange={(e) => set('workDayEnd', e.target.value)}
                />
              )}
            </FormField>
          </fieldset>
          <p className="text-xs text-muted-foreground">
            Logo upload arrives with file storage (attachments, P1-36).
          </p>
          <div className="flex justify-end">
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? 'Saving…' : 'Save settings'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
