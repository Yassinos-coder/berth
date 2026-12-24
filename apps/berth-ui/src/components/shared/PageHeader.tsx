import type { ReactNode } from 'react';
import { WaterLines } from '@/components/effects/WaterLines';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      data-page-header
      className={cn(
        'border-border relative -mx-4 flex min-h-36 flex-col justify-end gap-4 border-b px-4 pt-8 pb-5 first:-mt-6 md:-mx-8 md:px-8 md:first:-mt-8 lg:flex-row lg:items-end lg:justify-between',
        className,
      )}
    >
      {/* Faded out under the title so text never sits on a line. */}
      <WaterLines className="[mask-image:linear-gradient(90deg,transparent_30%,#000_75%)]" />
      <div className="relative min-w-0 space-y-1.5">
        <h1 className="text-3xl font-bold md:text-4xl">{title}</h1>
        {description ? (
          <p className="text-muted-foreground text-sm">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="relative flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
