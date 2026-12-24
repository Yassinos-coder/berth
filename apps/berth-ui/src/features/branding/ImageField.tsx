import { useRef, type ReactNode } from 'react';
import { Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandImage } from '@/features/branding/brandImage';
import { notify } from '@/lib/toast';

interface ImageFieldProps {
  id: string;
  label: string;
  hint: string;
  value: string | null;
  fallback: ReactNode;
  size: number;
  maxLength: number;
  onChange: (value: string | null) => void;
}

export function ImageField({ id, label, hint, value, fallback, size, maxLength, onChange }: ImageFieldProps) {
  const input = useRef<HTMLInputElement>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      onChange(await BrandImage.toPng(file, size, maxLength));
    } catch (error) {
      notify.error('Could not use that image', { description: (error as Error).message });
    }
  };

  return (
    <div className="space-y-2">
      <p id={`${id}-label`} className="text-sm font-medium">
        {label}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <span className="bg-muted flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border">
          {value ? <img src={value} alt="" className="size-10 object-contain" /> : fallback}
        </span>
        <input
          ref={input}
          id={id}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon"
          className="sr-only"
          tabIndex={-1}
          aria-labelledby={`${id}-label`}
          onChange={(event) => {
            void pick(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
          <Upload className="size-4" aria-hidden="true" /> Upload {label.toLowerCase()}
        </Button>
        {value ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
            Use default
          </Button>
        ) : null}
      </div>
      <p className="text-muted-foreground text-xs">{hint}</p>
    </div>
  );
}
