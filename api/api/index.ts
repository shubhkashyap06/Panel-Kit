/**
 * Vercel serverless entry. Every request is rewritten here (see vercel.json).
 * The Express app is created once per warm instance and reused.
 */
import { createApp } from '../src/app.js';
import { findDashboardDir } from '../src/dashboard.js';
import { createFirebaseDeps } from '../src/lib/firebase.js';

const app = createApp(createFirebaseDeps(), { dashboardDir: findDashboardDir() });
export default app;
