'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCurrentUser } from '@/lib/current-user';
import { cn } from '@/lib/utils';
import { ADMIN_TABS } from './tabs';

export function AdminTabs() {
  const pathname = usePathname();
  const user = useCurrentUser();
  const tabs = ADMIN_TABS.filter((tab) => tab.anyOf.some((key) => user.permissions.includes(key)));

  return (
    <nav aria-label="Administration" className="flex gap-1 overflow-x-auto border-b">
      {tabs.map((tab) => {
        const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors',
              active
                ? 'border-primary font-medium text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
