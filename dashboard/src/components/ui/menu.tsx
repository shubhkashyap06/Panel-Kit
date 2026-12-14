import * as M from '@radix-ui/react-dropdown-menu';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;

export function MenuContent({
  children, align = 'start', className, sideOffset = 6,
}: { children: ReactNode; align?: 'start' | 'end' | 'center'; className?: string; sideOffset?: number }) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={sideOffset}
        className={cn('glass z-50 min-w-[200px] rounded-lg p-1 animate-rise', className)}
      >
        {children}
      </M.Content>
    </M.Portal>
  );
}

export function MenuItem({
  children, onSelect, danger, icon, className,
}: { children: ReactNode; onSelect?: () => void; danger?: boolean; icon?: ReactNode; className?: string }) {
  return (
    <M.Item
      onSelect={onSelect}
      className={cn(
        'flex h-8 cursor-default select-none items-center gap-2 rounded-md px-2 text-sm outline-none',
        'data-[highlighted]:bg-ink/[0.07] [&_svg]:size-4 [&_svg]:text-ink-3',
        danger && 'text-danger [&_svg]:text-danger',
        className,
      )}
    >
      {icon}
      {children}
    </M.Item>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <M.Label className="px-2 pb-1 pt-1.5 text-2xs font-medium uppercase tracking-wider text-ink-3">{children}</M.Label>;
}

export function MenuSeparator() {
  return <M.Separator className="-mx-1 my-1 h-px bg-line/[0.08]" />;
}

export const MenuRadioGroup = M.RadioGroup;

export function MenuRadioItem({ value, children }: { value: string; children: ReactNode }) {
  return (
    <M.RadioItem
      value={value}
      className="relative flex h-8 cursor-default select-none items-center rounded-md pl-7 pr-2 text-sm outline-none data-[highlighted]:bg-ink/[0.07]"
    >
      <M.ItemIndicator className="absolute left-2.5">
        <span className="block size-1.5 rounded-full bg-ink" />
      </M.ItemIndicator>
      {children}
    </M.RadioItem>
  );
}
