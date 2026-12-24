import { useEffect, useRef } from 'react';
import { WaterRenderer } from '@/components/effects/waterRenderer';
import { useThemeStore } from '@/store/themeStore';
import { cn } from '@/lib/utils';

/** Slow water lines behind a header or a sign-in screen. Purely decorative. */
export function WaterLines({ className }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useThemeStore((state) => state.theme);

  useEffect(() => {
    if (!canvas.current) return;
    return WaterRenderer.start(canvas.current);
  }, [theme]);

  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 size-full', className)}
    />
  );
}
