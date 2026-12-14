import { ButtonLink } from '@/components/ui/button';

export function NotFound({ inline }: { inline?: boolean }) {
  return (
    <div className={inline ? 'py-16 text-center' : 'grid min-h-full place-items-center px-6 text-center'}>
      <div>
        <p className="num font-mono text-sm text-ink-3">404</p>
        <h1 className="mt-2 text-xl font-semibold">This page doesn’t exist</h1>
        <p className="mt-1 text-sm text-ink-2">It may have been moved or deleted.</p>
        <ButtonLink to="/" variant="secondary" className="mt-6">Go to your websites</ButtonLink>
      </div>
    </div>
  );
}
