import { useState, type FormEvent } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { FormField, Input } from '@/components/ui/input';
import { authErrorMessage, useAuth } from '@/lib/auth';
import { BRAND_NAME } from '@/lib/brand';
import { useSetupStatus } from '@/lib/setup';

export function LoginPage() {
  const { user, signIn, resetPassword } = useAuth();
  const [params] = useSearchParams();
  const setup = useSetupStatus();
  const [mode, setMode] = useState<'signin' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const next = params.get('next');
  // Same-site paths only: "//host" and "/\host" both mean another website to a browser.
  const safeNext = next && /^\/(?![/\\])[^\\\s]*$/.test(next) ? next : '/';
  if (user) return <Navigate to={safeNext} replace />;
  // A fresh install has no accounts yet: create the owner first.
  if (setup.data?.needsSetup) return <Navigate to={`/setup${window.location.search}`} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'signin') await signIn(email, password);
      else {
        await resetPassword(email).catch(() => undefined); // Don't reveal whether the account exists.
        setSent(true);
      }
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-full place-items-center px-5 py-16">
      <div className="w-full max-w-[380px] animate-rise">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <div className="glass rounded-xl p-6 sm:p-7">
          <h1 className="text-xl font-semibold">{mode === 'signin' ? 'Sign in' : 'Reset your password'}</h1>
          <p className="mt-1 text-sm text-ink-2">
            {mode === 'signin'
              ? `Manage your website content with ${BRAND_NAME}.`
              : 'We’ll email you a link to choose a new password.'}
          </p>

          {sent ? (
            <div className="mt-6 rounded-lg bg-accent-soft px-4 py-3 text-sm text-ink">
              If an account exists for <span className="font-medium">{email}</span>, a reset link is on its way.
            </div>
          ) : (
            <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
              <FormField label="Email">
                {(id) => (
                  <Input id={id} type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
                )}
              </FormField>
              {mode === 'signin' && (
                <FormField label="Password">
                  {(id) => (
                    <Input id={id} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                  )}
                </FormField>
              )}
              {error && <p className="text-sm text-danger" role="alert">{error}</p>}
              <Button type="submit" variant="primary" size="lg" className="w-full justify-center" loading={busy} disabled={!email || (mode === 'signin' && !password)}>
                {mode === 'signin' ? 'Sign in' : 'Send reset link'}
              </Button>
            </form>
          )}

          <div className="mt-5 text-center text-sm">
            <button
              type="button"
              className="text-ink-2 underline-offset-4 hover:text-ink hover:underline"
              onClick={() => { setMode(mode === 'signin' ? 'reset' : 'signin'); setError(''); setSent(false); }}
            >
              {mode === 'signin' ? 'Forgot your password?' : 'Back to sign in'}
            </button>
          </div>
        </div>
        <p className="mt-6 text-center text-xs text-ink-3">Access is by invitation. Ask your site owner for an invite.</p>
      </div>
    </div>
  );
}
