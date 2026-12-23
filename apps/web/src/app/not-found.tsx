import Link from 'next/link';
import { NotFoundState } from '@/components/states/states';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <NotFoundState
        title="Page not found"
        description="The page you are looking for does not exist or has moved."
        action={
          <Button asChild size="sm">
            <Link href="/dashboard">Go to dashboard</Link>
          </Button>
        }
      />
    </main>
  );
}
