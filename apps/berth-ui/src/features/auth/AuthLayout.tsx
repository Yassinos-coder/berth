import type { ReactNode } from 'react';
import { Ripple } from '@/components/canvasui/Ripple';
import { WaterLines } from '@/components/effects/WaterLines';
import { BrandMark } from '@/layout/BrandMark';
import { cn } from '@/lib/utils';

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  wide = false,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="bg-background relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-8">
      {/* Only the water is inside the effect: the form stays ordinary HTML. */}
      <Ripple className="inset-0" style={{ position: 'absolute' }}>
        <div className="bg-background relative h-full">
          <WaterLines className="pointer-events-none" />
        </div>
      </Ripple>
      <div
        className={cn(
          'bg-card page-enter relative w-full rounded-2xl border p-6 sm:p-8',
          wide ? 'max-w-lg' : 'max-w-md',
        )}
      >
        <BrandMark />
        <h1 className="mt-6 text-2xl font-bold">{title}</h1>
        <p className="text-muted-foreground mt-1.5 mb-6 text-sm">{subtitle}</p>
        {children}
        {footer ? (
          <p className="text-muted-foreground mt-6 text-sm">{footer}</p>
        ) : null}
      </div>
    </div>
  );
}
