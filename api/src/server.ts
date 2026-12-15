/** Local development server. In production Vercel uses api/index.ts instead. */
import { createApp } from './app.js';
import { findDashboardDir } from './dashboard.js';
import { createFirebaseDeps } from './lib/firebase.js';

const port = Number(process.env.PORT ?? 4000);
const dashboardDir = findDashboardDir();
createApp(createFirebaseDeps(), { dashboardDir }).listen(port, () => {
  console.log(`PanelKit API listening on http://localhost:${port}${dashboardDir ? ' (dashboard included)' : ''}`);
});
