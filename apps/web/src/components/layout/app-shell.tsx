'use client';

import { Menu, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { findNavItem } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { SidebarNav } from './sidebar-nav';
import { UserMenu } from './user-menu';
import { ChatPopupHost } from '@/features/chat/chat-popup';
import { NotificationBell } from '@/features/notifications/notification-bell';
import { PresenceSocket } from '@/features/realtime/presence-socket';
import { CurrentUserProvider } from '@/lib/current-user';
import type { AuthUser } from '@hey/shared-types';

function Brand() {
  return (
    <div className="flex h-14 items-center gap-2 px-5">
      <span className="flex size-7 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
        H
      </span>
      <span className="font-semibold tracking-tight">Heyjinie PM</span>
    </div>
  );
}

/** Desktop-first shell: persistent sidebar on large screens, drawer on small ones. */
export function AppShell({ user, children }: { user: AuthUser; children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const section = findNavItem(pathname);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  return (
    <CurrentUserProvider user={user}>
      <PresenceSocket />
      <ChatPopupHost />
      <div className="flex min-h-dvh">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:shadow"
        >
          Skip to content
        </a>

        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
          <Brand />
          <div className="flex-1 overflow-y-auto pb-4">
            <SidebarNav />
          </div>
        </aside>

        {mobileOpen ? (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button
              type="button"
              aria-label="Close navigation"
              className="absolute inset-0 bg-foreground/30"
              onClick={() => setMobileOpen(false)}
            />
            <aside
              id="mobile-nav"
              className="relative flex h-full w-64 flex-col border-r border-sidebar-border bg-sidebar shadow-lg"
            >
              <div className="flex items-center justify-between pr-2">
                <Brand />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Close navigation"
                  onClick={() => setMobileOpen(false)}
                >
                  <X />
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto pb-4">
                <SidebarNav onNavigate={() => setMobileOpen(false)} />
              </div>
            </aside>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur lg:px-6">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav"
              onClick={() => setMobileOpen(true)}
            >
              <Menu />
            </Button>
            <p className={cn('truncate text-sm font-medium', !section && 'text-muted-foreground')}>
              {section?.label ?? 'Heyjinie PM'}
            </p>
            <div className="ml-auto flex items-center gap-2">
              <NotificationBell />
              <UserMenu user={user} />
            </div>
          </header>
          <main id="main" className="flex-1 px-4 py-6 lg:px-8">
            {children}
          </main>
        </div>
      </div>
    </CurrentUserProvider>
  );
}
