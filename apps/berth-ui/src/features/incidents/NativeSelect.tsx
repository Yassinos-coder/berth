import { useId } from 'react';
import { Label } from '@/components/ui/label';

interface NativeSelectProps {
  label: string;
  value: string;
  options: string[][];
  onChange: (value: string) => void;
}

export function NativeSelect({ label, value, options, onChange }: NativeSelectProps) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="border-input bg-card focus-visible:ring-ring/40 h-9 w-full rounded-md border px-3 text-base outline-none focus-visible:ring-[3px] md:text-sm"
      >
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
