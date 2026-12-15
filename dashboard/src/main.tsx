import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { Toaster } from 'sonner';
import { router } from './App';
import { SetupNeeded } from './pages/SetupNeeded';
import { ApiError } from './lib/api';
import { AuthProvider } from './lib/auth';
import { applyBrand } from './lib/brand';
import { firebaseConfigured } from './lib/firebase';
import './index.css';

applyBrand();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {firebaseConfigured ? (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
          <Toaster
            position="bottom-right"
            gap={10}
            offset={20}
            toastOptions={{
              classNames: {
                // Solid surface in both themes (a translucent toast over a busy preview is unreadable).
                toast:
                  '!bg-surface !text-ink !border !border-line/10 !rounded-xl !shadow-pop !font-sans !text-sm !items-start !gap-3 !px-4 !py-3.5 !w-[360px]',
                title: '!text-ink !font-semibold !leading-snug',
                description: '!text-ink-2 !text-[13px] !leading-relaxed !mt-0.5',
                icon: '!mt-0.5',
                success: '[&_[data-icon]]:!text-ok',
                warning: '[&_[data-icon]]:!text-warn',
                error: '[&_[data-icon]]:!text-danger',
                info: '[&_[data-icon]]:!text-accent',
                actionButton: '!bg-accent !text-accent-ink !rounded-md !font-medium',
                cancelButton: '!bg-sunken !text-ink-2 !rounded-md',
                closeButton: '!bg-surface !text-ink-3 !border-line/10',
              },
            }}
          />
        </AuthProvider>
      </QueryClientProvider>
    ) : (
      <SetupNeeded />
    )}
  </StrictMode>,
);
