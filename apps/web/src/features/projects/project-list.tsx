'use client';

import { FolderKanban, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useCan } from '@/lib/current-user';
import { useProjects } from './api';
import { PROJECT_PRIORITY_LABEL, PROJECT_STATUS_LABEL, PROJECT_STATUS_VARIANT } from './format';

export function ProjectList() {
  const canCreate = useCan('projects.create');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const projects = useProjects({
    q: q || undefined,
    status: status || undefined,
    page,
    pageSize: 25,
    sort: 'updatedAt:desc',
  });

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b p-3">
        <Input
          value={q}
          onChange={(event) => {
            setQ(event.target.value);
            setPage(1);
          }}
          placeholder="Search by name or key"
          className="max-w-xs"
        />
        <Select
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          className="w-40"
        >
          <option value="">All statuses</option>
          {Object.entries(PROJECT_STATUS_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        {canCreate ? (
          <Button className="ml-auto" asChild>
            <Link href="/projects/new">
              <Plus /> New project
            </Link>
          </Button>
        ) : null}
      </div>
      <QueryState query={projects}>
        {({ items, pagination }) =>
          items.length === 0 ? (
            <EmptyState
              icon={FolderKanban}
              title="No projects yet"
              description={
                canCreate
                  ? 'Create a project to start planning work and adding members.'
                  : 'Projects you belong to will appear here.'
              }
              action={
                canCreate ? (
                  <Button asChild>
                    <Link href="/projects/new">Create project</Link>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <Table>
                <THead>
                  <tr>
                    <TH>Project</TH>
                    <TH>Key</TH>
                    <TH>Status</TH>
                    <TH className="hidden md:table-cell">Manager</TH>
                    <TH className="hidden lg:table-cell">Dates</TH>
                    <TH className="hidden sm:table-cell">Members</TH>
                  </tr>
                </THead>
                <TBody>
                  {items.map((project) => (
                    <TR key={project.id}>
                      <TD>
                        <Link
                          href={`/projects/${project.key}`}
                          className="font-medium hover:underline"
                        >
                          {project.name}
                        </Link>
                        <div className="text-xs text-muted-foreground">
                          {PROJECT_PRIORITY_LABEL[project.priority]}
                        </div>
                      </TD>
                      <TD className="font-mono text-sm">{project.key}</TD>
                      <TD>
                        <Badge variant={PROJECT_STATUS_VARIANT[project.status]}>
                          {PROJECT_STATUS_LABEL[project.status]}
                        </Badge>
                      </TD>
                      <TD className="hidden md:table-cell">{project.manager.name}</TD>
                      <TD className="hidden lg:table-cell text-muted-foreground">
                        {project.startDate ?? '—'} → {project.targetEndDate ?? '—'}
                      </TD>
                      <TD className="hidden sm:table-cell">{project.memberCount}</TD>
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
                  <span className="text-sm text-muted-foreground">
                    Page {pagination.page} of {pagination.totalPages}
                  </span>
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
