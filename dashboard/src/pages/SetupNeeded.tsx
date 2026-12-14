import { Logo } from '@/components/Logo';
import { CodeBlock } from '@/components/ui/misc';

/** Shown when the dashboard is built without Firebase config — helps whoever deploys it. */
export function SetupNeeded() {
  return (
    <div className="mx-auto max-w-xl px-6 py-20">
      <Logo />
      <h1 className="mt-8 text-2xl font-semibold">Almost there</h1>
      <p className="mt-2 text-ink-2">
        This dashboard needs your Firebase web config. Create <span className="font-mono text-sm">dashboard/.env.local</span>{' '}
        with these values (Firebase console → Project settings → Your apps), then rebuild.
      </p>
      <div className="mt-6">
        <CodeBlock
          language=".env.local"
          code={`VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project
VITE_FIREBASE_APP_ID=...
VITE_API_URL=https://your-api.vercel.app`}
        />
      </div>
    </div>
  );
}
