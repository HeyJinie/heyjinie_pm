'use client';

import { useState } from 'react';
import { QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { formatDateTime } from '@/lib/datetime';
import { useAuditLogs } from './audit-api';

export function AuditAdmin() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const logs = useAuditLogs({ q: q || undefined, page });

  return (
    <Card>
      <div className="border-b p-3">
        <Input
          value={q}
          onChange={(event) => {
            setQ(event.target.value);
            setPage(1);
          }}
          placeholder="Search action, resource or request ID"
          className="max-w-sm"
        />
      </div>
      <QueryState query={logs}>
        {({ items, pagination }) =>
          items.length === 0 ? (
            <EmptyState
              title="No audit events"
              description="Sign-in, access, project and ticket changes are recorded here."
            />
          ) : (
            <>
              <Table>
                <THead>
                  <TR>
                    <TH>When</TH>
                    <TH>Actor</TH>
                    <TH>Action</TH>
                    <TH>Resource</TH>
                    <TH>Request</TH>
                  </TR>
                </THead>
                <TBody>
                  {items.map((item) => (
                    <TR key={item.id}>
                      <TD className="whitespace-nowrap">{formatDateTime(item.createdAt)}</TD>
                      <TD>{item.actor?.name ?? 'System'}</TD>
                      <TD className="font-mono text-xs">{item.action}</TD>
                      <TD>
                        {item.resourceType}
                        {item.resourceId ? ` · ${item.resourceId.slice(0, 8)}` : ''}
                      </TD>
                      <TD className="font-mono text-xs">{item.requestId ?? '—'}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
              {pagination.totalPages > 1 ? (
                <div className="flex items-center justify-end gap-2 border-t p-3">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((value) => value - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    Next
                  </Button>
                </div>
              ) : null}
            </>
          )
        }
      </QueryState>
    </Card>
  );
}
