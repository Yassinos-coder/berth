import { Link } from 'react-router-dom';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <AuthLayout
      title="Off the map"
      subtitle="This page doesn’t exist. It may have been removed or the link is wrong."
    >
      <Button asChild className="w-full">
        <Link to="/">Back to overview</Link>
      </Button>
    </AuthLayout>
  );
}
