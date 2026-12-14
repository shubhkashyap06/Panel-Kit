import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';

const env = import.meta.env;

/** True when the Firebase web config has been provided (see .env.example). */
export const firebaseConfigured = Boolean(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID);

let app: FirebaseApp | undefined;
let authInstance: Auth | undefined;

if (firebaseConfigured) {
  app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  });
  authInstance = getAuth(app);
  // `npm run demo` — local Firebase emulators, no real project needed.
  if (env.VITE_USE_EMULATORS === 'true') {
    connectAuthEmulator(authInstance, 'http://127.0.0.1:9099', { disableWarnings: true });
  }
}

export function auth(): Auth {
  if (!authInstance) throw new Error('Firebase is not configured');
  return authInstance;
}
