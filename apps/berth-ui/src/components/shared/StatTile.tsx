import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { RollingNumber } from '@/components/shared/RollingNumber';
import { cn } from '@/lib/utils';

interface StatTileProps {
  label: string;
  value: string | number;
  /** Appended to a numeric value, such as "%". */
  suffix?: string;
  hint?: string;
  icon: LucideIcon;
  accent?: 'primary' | 'success' | 'warning' | 'destructive';
}

const ACCENT: Record<NonNullable<StatTileProps['accent']>, string> = {
  primary: 'text-muted-foreground',
  success: 'text-success',
  warning: 'text-warning',
  destructive: 'text-destructive',
};

export function StatTile({
  label,
  value,
  suffix,
  hint,
  icon: Icon,
  accent = 'primary',
}: StatTileProps) {
  return (
    <Card className="gap-0 p-5">
      <span className="text-muted-foreground flex items-center gap-2 text-sm font-medium">
        <Icon className={cn('size-4', ACCENT[accent])} aria-hidden="true" />
        {label}
      </span>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="font-display text-4xl font-bold tabular-nums">
          {typeof value === 'number' ? (
            <RollingNumber value={value} suffix={suffix} />
          ) : (
            value
          )}
        </span>
        {hint ? (
          <span className="text-muted-foreground text-xs">{hint}</span>
        ) : null}
      </div>
    </Card>
  );
}
