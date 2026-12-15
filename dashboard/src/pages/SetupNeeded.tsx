import { Logo } from '@/components/Logo';
import { CodeBlock } from '@/components/ui/misc';

/** Shown when the dashboard is built without Firebase config — helps whoever deploys it. */
export function SetupNeeded() {
  return (
    <div className="mx-auto max-w-xl px-6 py-20">
      <Logo />
      <h1 className="mt-8 text-2xl font-semibold">Almost there</h1>
      <p className="mt-2 text-ink-2">
        This dashboard needs your Firebase web config (Firebase console → Project settings → Your apps).
        The easiest way is <span className="font-mono text-sm">npx create-panelkit</span>, which sets everything up.
        To do it by hand, add these environment variables to your hosting project and redeploy:
      </p>
      <div className="mt-6">
        <CodeBlock
          language="Environment variables"
          code={`FIREBASE_PROJECT_ID=your-project
FIREBASE_WEB_API_KEY=...
FIREBASE_WEB_APP_ID=...`}
        />
      </div>
      <p className="mt-4 text-sm text-ink-2">
        Running the dashboard separately? Put <span className="font-mono">VITE_FIREBASE_*</span> and{' '}
        <span className="font-mono">VITE_API_URL</span> in <span className="font-mono">dashboard/.env.local</span> instead
        (see <span className="font-mono">dashboard/.env.example</span>).
      </p>
    </div>
  );
}
