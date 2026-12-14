import { BRAND_NAME } from '@/lib/brand';
import { cn } from '@/lib/utils';

/**
 * The PanelKit mark: a "P" built from two panels — a stem (the sidebar) and a
 * rounded bowl (the content panel) — separated by a gap. It reads as a letter and
 * as an app layout at once. The bowl takes the brand accent, so white-label
 * colours flow through. Tile and stem swap automatically in dark mode.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-6 shrink-0', className)} aria-hidden>
      <rect width="32" height="32" rx="9" className="fill-ink" />
      <rect x="8.5" y="7" width="5.5" height="18" rx="2.75" className="fill-bg" />
      <path d="M16.7 7H18a5.5 5.5 0 0 1 0 11H16.7a1.2 1.2 0 0 1-1.2-1.2V8.2a1.2 1.2 0 0 1 1.2-1.2Z" className="fill-accent" />
    </svg>
  );
}

/** Mark + wordmark. "Kit" is set a step quieter so the name reads as Panel·Kit at a glance. */
export function Logo({ className }: { className?: string }) {
  const split = /^(Panel)(Kit)$/.exec(BRAND_NAME);
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark />
      <span className="font-display text-[15px] font-semibold tracking-[-0.02em]">
        {split ? <>{split[1]}<span className="text-ink-2">{split[2]}</span></> : BRAND_NAME}
      </span>
    </span>
  );
}
