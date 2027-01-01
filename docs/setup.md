# Manual setup

`npm run setup` does all of this for you, and [create-panelkit](../create-panelkit/README.md) lists its options. To do it by hand:

1. **Firebase**: create a project. Enable **Authentication → Email/Password** and **Firestore**, then add a **Web app**. Publish the rules and indexes:
   ```bash
   cd firebase && firebase deploy --only firestore --project YOUR_PROJECT_ID
   ```
2. **Vercel**: import this repository with **Root Directory** set to `api`. Set these environment variables (`api/.env.example` explains each one):
   - From a service-account key (Project settings → Service accounts): `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`. **Never commit the key file.**
   - From the web app config: `FIREBASE_WEB_API_KEY`, `FIREBASE_WEB_APP_ID`.
   - `MEDIA_STORAGE=firestore` (free Spark plan) or `cloud-storage` (Blaze).
   - `SETUP_TOKEN`: any random string of 16+ characters.

   The build (`npm run vercel-build`) compiles the dashboard into the deployment.
3. Open `https://YOUR-SITE.vercel.app/setup?token=YOUR_SETUP_TOKEN` and create the owner account. The setup screen closes for good once an owner exists. Without `SETUP_TOKEN` it stays locked; use `npm run create-admin -- you@example.com` instead.
4. Sign in, create a site from a starter, add your website's address under **Settings → Allowed websites**, and paste the snippet from **Connect website**.

Prefer separate hosts? Build the dashboard with `VITE_API_URL` and the `VITE_FIREBASE_*` variables (`dashboard/.env.example`) and host `dashboard/dist` anywhere. Set `PANELKIT_DASHBOARD=false` on the API to deploy only the API.
For Cloud Storage uploads, apply `firebase/storage-cors.json` to your bucket (`gcloud storage buckets update gs://BUCKET --cors-file=…`).

## Cost

The free tiers are enough: Firebase **Spark** (uploaded files are stored in Firestore) and Vercel **Hobby**. Hobby is for non-commercial use, so client work needs Vercel Pro.

## Import existing content

```bash
npm run import -w api -- ./content.json   # see api/scripts/import.ts for the format
```
