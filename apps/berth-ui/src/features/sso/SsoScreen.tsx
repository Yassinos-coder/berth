import { Link } from 'react-router-dom';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { Button } from '@/components/ui/button';

/** The screen someone watches while the identity provider signs them in. */
export function SsoScreen({ step, error }: { step: string; error?: string }) {
  if (error) {
    return (
      <AuthLayout title="Could not sign you in" subtitle={error}>
        <Button asChild className="w-full">
          <Link to="/login">Back to sign in</Link>
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Signing you in" subtitle={step}>
      <div className="bg-muted working-bar h-1 overflow-hidden rounded-full" role="status" aria-label={step} />
    </AuthLayout>
  );
}
