import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

const base =
  'w-full rounded-md bg-surface px-2.5 text-sm text-ink placeholder:text-ink-3 shadow-card transition-shadow ' +
  'focus:outline-none focus:shadow-[0_0_0_1px_hsl(var(--accent)/0.6),0_0_0_4px_hsl(var(--accent)/0.12)] ' +
  'disabled:cursor-not-allowed disabled:bg-sunken disabled:text-ink-3 aria-[invalid=true]:shadow-[0_0_0_1px_hsl(var(--danger)/0.7)]';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest }, ref,
) {
  return <input ref={ref} className={cn(base, 'h-8', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, rows = 3, ...rest }, ref,
) {
  return <textarea ref={ref} rows={rows} className={cn(base, 'min-h-[72px] resize-y py-2 leading-relaxed', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest }, ref,
) {
  return (
    <div className="relative">
      <select ref={ref} className={cn(base, 'h-8 appearance-none pr-8', className)} {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
    </div>
  );
});

export function Label({ htmlFor, children, required }: { htmlFor?: string; children: ReactNode; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-ink">
      {children}
      {required && <span className="ml-0.5 text-ink-3" aria-label="required">*</span>}
    </label>
  );
}

/** Label + control + help/error. Pass a render function to receive the generated id. */
export function FormField({
  label, help, error, required, children, className,
}: {
  label?: ReactNode;
  help?: ReactNode;
  error?: string;
  required?: boolean;
  children: (id: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      {label && <Label htmlFor={id} required={required}>{label}</Label>}
      {children(id)}
      {error ? (
        <p className="mt-1.5 text-xs text-danger" role="alert">{error}</p>
      ) : help ? (
        <p className="mt-1.5 text-xs text-ink-3">{help}</p>
      ) : null}
    </div>
  );
}
