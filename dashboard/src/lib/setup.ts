import { useQuery } from '@tanstack/react-query';
import { API_URL, ApiError } from './api';

/** First-run setup (see api/src/routes/setup.ts). These calls need no sign-in. */
export interface SetupStatus { needsSetup: boolean; enabled: boolean }

export function useSetupStatus() {
  return useQuery({
    queryKey: ['setup-status'],
    queryFn: async (): Promise<SetupStatus> => {
      const res = await fetch(`${API_URL}/v1/setup`);
      // An older API without the endpoint: behave as an install that is already set up.
      if (!res.ok) return { needsSetup: false, enabled: false };
      return ((await res.json()) as { data: SetupStatus }).data;
    },
    retry: false,
    staleTime: 30_000,
  });
}

export async function runSetup(body: { token: string; name: string; email: string; password: string }) {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Can’t reach the server. Check your connection and try again.');
  }
  const json = (await res.json().catch(() => ({}))) as { data?: { email: string; warning?: string }; error?: { message?: string } };
  if (!res.ok) throw new ApiError(res.status, json.error?.message ?? 'Setup failed. Try again.');
  return json.data!;
}
