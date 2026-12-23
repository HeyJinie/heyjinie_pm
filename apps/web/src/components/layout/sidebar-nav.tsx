'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCurrentUser } from '@/lib/current-user';
import { findNavItem, isAvailable, visibleNav } from '@/lib/navigation';
import { cn } from '@/lib/utils';

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const active = findNavItem(pathname);
  const user = useCurrentUser();

  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5 px-2">
      {visibleNav(user.permissions).map((item) => {
        const Icon = item.icon;
        const isActive = active?.href === item.href;
        const available = isAvailable(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
              'hover:bg-sidebar-accent hover:text-foreground',
              isActive
                ? 'bg-sidebar-accent font-medium text-foreground'
                : 'text-sidebar-foreground',
              !available && !isActive && 'text-sidebar-foreground/60',
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="flex-1 truncate">{item.label}</span>
            {!available ? (
              <span className="rounded border px-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                Soon
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
