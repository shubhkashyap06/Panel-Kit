import * as S from '@radix-ui/react-switch';
import * as T from '@radix-ui/react-tabs';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Switch({
  checked, onCheckedChange, id, disabled,
}: { checked: boolean; onCheckedChange: (v: boolean) => void; id?: string; disabled?: boolean }) {
  return (
    <S.Root
      id={id}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onCheckedChange}
      className="relative h-[22px] w-[38px] shrink-0 rounded-full bg-ink/15 transition-colors data-[state=checked]:bg-accent disabled:opacity-50"
    >
      <S.Thumb className="block size-[18px] translate-x-[2px] rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-transform duration-200 data-[state=checked]:translate-x-[18px]" />
    </S.Root>
  );
}

/** Segmented control (iOS-style) built on Radix Tabs for keyboard support. */
export function Segmented<T extends string>({
  value, onChange, options, className,
}: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: ReactNode }>; className?: string }) {
  return (
    <T.Root value={value} onValueChange={(v) => onChange(v as T)}>
      <T.List className={cn('inline-flex rounded-lg bg-ink/[0.06] p-0.5', className)}>
        {options.map((o) => (
          <T.Trigger
            key={o.value}
            value={o.value}
            className="h-7 rounded-md px-3 text-sm font-medium text-ink-2 transition-all data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-card"
          >
            {o.label}
          </T.Trigger>
        ))}
      </T.List>
    </T.Root>
  );
}
