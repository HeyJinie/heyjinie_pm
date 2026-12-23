'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '?';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

const SIZES = {
  sm: 'size-6 text-[10px]',
  md: 'size-8 text-xs',
  lg: 'size-16 text-lg',
} as const;

/**
 * Profile photo when the person uploaded one (P1-09), initials otherwise or if
 * the photo fails to load. Decorative: the name is always shown next to it.
 */
export function UserAvatar({
  name,
  src,
  size = 'md',
}: {
  name: string;
  src?: string | null;
  size?: keyof typeof SIZES;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;

  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent font-semibold text-accent-foreground',
        SIZES[size],
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- authenticated redirect to a signed URL; next/image cannot optimize it
        <img
          src={src!}
          alt=""
          className="size-full object-cover"
          loading="lazy"
          onError={() => setFailedSrc(src!)}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}
