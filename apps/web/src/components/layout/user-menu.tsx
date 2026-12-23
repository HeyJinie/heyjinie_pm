'use client';

import type { AuthUser } from '@hey/shared-types';
import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/features/people/user-avatar';
import { apiRequest } from '@/lib/api-client';

export function UserMenu({ user }: { user: AuthUser }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Session may already be gone; the login page is the right place either way.
    }
    router.replace('/login?signedOut=1');
    router.refresh();
  }

  return (
    <div className="flex items-center gap-3">
      <Link
        href="/profile"
        title="My profile"
        className="flex items-center gap-3 rounded-md px-1 py-0.5 hover:bg-accent"
      >
        <span className="hidden text-right sm:block">
          <span className="block text-sm font-medium leading-tight">{user.name}</span>
          <span className="block text-xs text-muted-foreground">{user.email}</span>
        </span>
        <UserAvatar name={user.name} src={user.avatarUrl} />
        <span className="sr-only">My profile</span>
      </Link>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Sign out"
        title="Sign out"
        onClick={() => void signOut()}
        disabled={signingOut}
      >
        <LogOut />
      </Button>
    </div>
  );
}
