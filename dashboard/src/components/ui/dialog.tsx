import * as D from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { Input } from './input';

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({
  title, description, children, footer, size = 'md', className,
}: {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const width = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size];
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-[hsl(228_20%_6%/0.28)] backdrop-blur-[2px] animate-fade-in" />
      <D.Content
        className={cn(
          'glass fixed left-1/2 top-[12vh] z-50 flex max-h-[76vh] w-[calc(100vw-2rem)] -translate-x-1/2 flex-col rounded-xl animate-rise focus:outline-none',
          width,
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-5">
          <div>
            <D.Title className="text-lg font-semibold">{title}</D.Title>
            {description ? (
              <D.Description className="mt-1 text-sm text-ink-2">{description}</D.Description>
            ) : (
              <D.Description className="sr-only">{typeof title === 'string' ? title : 'Dialog'}</D.Description>
            )}
          </div>
          <D.Close className="-mr-1.5 -mt-1 grid size-7 place-items-center rounded-md text-ink-3 hover:bg-ink/[0.06] hover:text-ink" aria-label="Close">
            <X className="size-4" />
          </D.Close>
        </div>
        {children && <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>}
        {footer && <div className="flex justify-end gap-2 border-t border-line/[0.07] px-5 py-3">{footer}</div>}
      </D.Content>
    </D.Portal>
  );
}

/** Confirmation dialog. With `typeToConfirm`, the user must type that text first (for destructive actions). */
export function ConfirmDialog({
  open, onOpenChange, title, description, confirmLabel = 'Confirm', danger, typeToConfirm, onConfirm, loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  typeToConfirm?: string;
  onConfirm: () => void;
  loading?: boolean;
}) {
  const [typed, setTyped] = useState('');
  const ok = !typeToConfirm || typed === typeToConfirm;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) setTyped(''); onOpenChange(o); }}>
      <DialogContent
        size="sm"
        title={title}
        description={description}
        footer={
          <>
            <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
            <Button variant={danger ? 'danger' : 'primary'} disabled={!ok} loading={loading} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </>
        }
      >
        {typeToConfirm && (
          <div>
            <p className="mb-2 text-sm text-ink-2">
              Type <span className="font-mono font-medium text-ink">{typeToConfirm}</span> to confirm.
            </p>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus spellCheck={false} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
