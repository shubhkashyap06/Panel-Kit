import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { FormField, Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/misc';
import { ApiError } from '@/lib/api';
import { authErrorMessage, useAuth } from '@/lib/auth';
import { BRAND_NAME } from '@/lib/brand';
import { runSetup, useSetupStatus } from '@/lib/setup';

/** First visit to a new install: create the owner account (the link from create-panelkit carries the code). */
export function SetupPage() {
  const status = useSetupStatus();
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [linkToken] = useState(() => params.get('token') ?? '');
  const [token, setToken] = useState(linkToken);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The code is a secret: keep it out of the address bar and browser history once read.
  useEffect(() => {
    if (linkToken) window.history.replaceState(null, '', window.location.pathname);
  }, [linkToken]);

  if (status.isLoading) {
    return <div className="grid min-h-full place-items-center"><Spinner className="size-5 text-ink-3" /></div>;
  }
  if (!status.data?.needsSetup) return <Navigate to="/login" replace />;

  const mismatch = confirm.length > 0 && confirm !== password;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (mismatch) return;
    setError('');
    setBusy(true);
    try {
      const result = await runSetup({ token: token.trim(), name: name.trim(), email: email.trim(), password });
      try {
        await signIn(result.email, password);
      } catch (err) {
        throw new Error(result.warning ?? authErrorMessage(err));
      }
      if (result.warning) toast.warning('One more step in Firebase', { description: result.warning, duration: 30_000 });
      else toast.success(`Welcome to ${BRAND_NAME}`, { description: 'Next, create your first website.' });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Setup failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-full place-items-center px-5 py-16">
      <div className="w-full max-w-[400px] animate-rise">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <div className="glass rounded-xl p-6 sm:p-7">
          <h1 className="text-xl font-semibold">Set up {BRAND_NAME}</h1>
          <p className="mt-1 text-sm text-ink-2">Create the owner account. You can invite your team afterwards.</p>

          {!status.data.enabled ? (
            <div className="mt-6 rounded-lg bg-warn/10 px-4 py-3 text-sm text-ink">
              Setup is locked. Set <span className="font-mono">SETUP_TOKEN</span> (16+ characters) on your hosting project and
              redeploy, then open <span className="font-mono">/setup?token=…</span> with that value.
            </div>
          ) : (
            <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
              {!linkToken && (
                <FormField label="Setup code" help="Printed by create-panelkit when it deployed this site (SETUP_TOKEN).">
                  {(id) => <Input id={id} autoComplete="off" required value={token} onChange={(e) => setToken(e.target.value)} />}
                </FormField>
              )}
              <FormField label="Your name">
                {(id) => <Input id={id} autoComplete="name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />}
              </FormField>
              <FormField label="Email">
                {(id) => <Input id={id} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}
              </FormField>
              <FormField label="Password" help="At least 8 characters.">
                {(id) => <Input id={id} type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}
              </FormField>
              <FormField label="Confirm password">
                {(id) => <Input id={id} type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={mismatch} />}
              </FormField>
              {mismatch && <p className="text-sm text-danger">The passwords don’t match.</p>}
              {error && <p className="text-sm text-danger" role="alert">{error}</p>}
              <Button
                type="submit" variant="primary" size="lg" className="w-full justify-center" loading={busy}
                disabled={!token.trim() || !email || password.length < 8 || confirm !== password}
              >
                Create owner account
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
