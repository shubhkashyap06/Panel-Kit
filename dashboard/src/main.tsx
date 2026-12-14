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
            toastOptions={{
              classNames: {
                toast: 'glass !rounded-lg !border-0 !text-ink !text-sm !font-sans',
                description: '!text-ink-2',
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
