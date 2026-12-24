import type { UseFormReturn } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { OnboardingValues } from '@/features/onboarding/schemas/onboardingSchema';

interface AccountStepProps {
  form: UseFormReturn<OnboardingValues>;
  setupKeyRequired: boolean;
}

export function AccountStep({ form, setupKeyRequired }: AccountStepProps) {
  const {
    register,
    formState: { errors },
  } = form;

  return (
    <div className="space-y-4">
      {setupKeyRequired ? (
        <div className="space-y-2">
          <Label htmlFor="setupKey">Setup key</Label>
          <Input
            id="setupKey"
            className="font-mono"
            placeholder="xxxx-xxxx-xxxx-xxxx"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(errors.setupKey)}
            aria-describedby="setupKey-help"
            {...register('setupKey', {
              // Cleared on typing: a message that vanishes on blur shifts the button mid-click.
              onChange: () => form.clearErrors('setupKey'),
            })}
          />
          {errors.setupKey ? <p className="text-destructive text-xs">{errors.setupKey.message}</p> : null}
          <p id="setupKey-help" className="text-muted-foreground text-xs">
            The installer printed it when it finished. To see it again, run{' '}
            <code className="font-mono break-all">sudo grep SETUP_KEY /opt/berth/.env</code> on your server.
          </p>
        </div>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="name">Full name</Label>
        <Input
          id="name"
          placeholder="Ada Lovelace"
          autoComplete="name"
          aria-invalid={Boolean(errors.name)}
          {...register('name')}
        />
        {errors.name ? <p className="text-destructive text-xs">{errors.name.message}</p> : null}
      </div>
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          aria-invalid={Boolean(errors.email)}
          {...register('email')}
        />
        {errors.email ? <p className="text-destructive text-xs">{errors.email.message}</p> : null}
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          placeholder="At least 8 characters"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.password)}
          {...register('password')}
        />
        {errors.password ? <p className="text-destructive text-xs">{errors.password.message}</p> : null}
      </div>
    </div>
  );
}
