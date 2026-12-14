import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn, copy } from '@/lib/utils';

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn('size-4 animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

const STATUS = {
  published: { label: 'Published', dot: 'bg-ok', text: 'text-ok' },
  changed: { label: 'Unpublished changes', dot: 'bg-warn', text: 'text-warn' },
  draft: { label: 'Draft', dot: 'bg-ink-3', text: 'text-ink-3' },
} as const;

export function StatusPill({ status, compact }: { status: keyof typeof STATUS; compact?: boolean }) {
  const s = STATUS[status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', s.text)} title={s.label}>
      <span className={cn('size-1.5 rounded-full', s.dot)} />
      {!compact && s.label}
    </span>
  );
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent'; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center rounded-full px-2 text-2xs font-medium',
        tone === 'accent' ? 'bg-accent-soft text-accent' : 'bg-ink/[0.06] text-ink-2',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function PageHeader({
  title, description, actions, eyebrow,
}: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs text-ink-3">{eyebrow}</div>}
        <h1 className="truncate text-2xl font-semibold">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}

export function EmptyState({
  icon, title, description, action,
}: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      {icon && <div className="mb-4 grid size-10 place-items-center rounded-lg bg-sunken text-ink-3 [&_svg]:size-5">{icon}</div>}
      <h3 className="text-base font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-2">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-ink/[0.06]', className)} />;
}

export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="card divide-y divide-line/[0.06]">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3.5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="ml-auto h-4 w-20" />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card px-5 py-4 text-sm">
      <p className="font-medium text-danger">Couldn’t load this</p>
      <p className="mt-1 text-ink-2">{message}</p>
      {onRetry && (
        <button className="mt-3 text-sm font-medium text-ink underline underline-offset-2" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function CopyButton({ text, label = 'Copy', className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copy(text)) {
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        }
      }}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink [&_svg]:size-3.5',
        className,
      )}
    >
      {done ? <Check className="text-ok" /> : <Copy />}
      {done ? 'Copied' : label}
    </button>
  );
}

export function CodeBlock({ code, language }: { code: string; language?: string }) {
  return (
    <div className="overflow-hidden rounded-lg bg-[hsl(228_12%_9%)] text-[hsl(40_15%_90%)] shadow-card dark:bg-sunken">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-1.5">
        <span className="font-mono text-2xs uppercase tracking-wider text-white/40">{language}</span>
        <CopyButton text={code} className="text-white/60 hover:bg-white/10 hover:text-white" />
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[12.5px] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2.5 mt-8 flex items-center justify-between first:mt-0">
      <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-3">{children}</h2>
      {aside}
    </div>
  );
}
