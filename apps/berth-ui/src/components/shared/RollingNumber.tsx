import { useLayoutEffect, useRef } from 'react';
import { animate, useReducedMotion } from 'motion/react';

/** Rolls to a new value when it changes. The first value appears as is. */
export function RollingNumber({ value, suffix = '' }: { value: number; suffix?: string }) {
  const node = useRef<HTMLSpanElement>(null);
  const previous = useRef(value);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = value;
    const element = node.current;
    if (!element) return;
    if (from === value || reduced) {
      element.textContent = `${value}${suffix}`;
      return;
    }
    const controls = animate(from, value, {
      duration: 0.25,
      ease: 'easeOut',
      onUpdate: (current) => {
        element.textContent = `${Math.round(current)}${suffix}`;
      },
    });
    return () => controls.stop();
  }, [value, suffix, reduced]);

  return <span ref={node} />;
}
