'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationPreferenceItem } from '@hey/shared-types';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/api-client';

const EVENTS = [
  'ticket.assigned',
  'ticket.transitioned',
  'ticket.commented',
  'ticket.created',
  'chat.message',
];

export default function NotificationsPage() {
  const client = useQueryClient();
  const prefs = useQuery({
    queryKey: ['notifications', 'preferences'],
    queryFn: async () =>
      (await apiRequest<NotificationPreferenceItem[]>('/notifications/preferences')).data,
  });
  const save = useMutation({
    mutationFn: async (input: NotificationPreferenceItem) =>
      apiRequest('/notifications/preferences', { method: 'POST', body: input }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['notifications', 'preferences'] });
    },
  });

  function enabled(eventType: string, channel: 'IN_APP' | 'EMAIL') {
    const found = prefs.data?.find(
      (item) => item.eventType === eventType && item.channel === channel,
    );
    return found ? found.enabled : channel === 'IN_APP';
  }

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Choose in-app and email delivery for ticket and chat events."
      />
      <Card>
        <CardHeader>
          <CardTitle>Preferences</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {EVENTS.map((eventType) => (
            <div
              key={eventType}
              className="flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <span>{eventType}</span>
              <div className="flex gap-2">
                {(['IN_APP', 'EMAIL'] as const).map((channel) => (
                  <Button
                    key={channel}
                    size="sm"
                    variant={enabled(eventType, channel) ? 'default' : 'outline'}
                    onClick={() =>
                      save.mutate({
                        eventType,
                        channel,
                        enabled: !enabled(eventType, channel),
                      })
                    }
                  >
                    {channel === 'IN_APP' ? 'In-app' : 'Email'}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
