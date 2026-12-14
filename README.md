<p align="center"><img src="dashboard/public/favicon.svg" width="72" height="72" alt="PanelKit logo"></p>
<h1 align="center">PanelKit</h1>
<p align="center">Made by <a href="https://github.com/shubhkashyap06">Shubh Kashyap</a></p>

A multi-tenant headless CMS you can connect to **any** website: plain HTML, WordPress, Webflow, React, Next.js, anything.
Editors change content in a clean dashboard, press **Publish**, and the live site updates within seconds. No redeploys.

```
 Dashboard (React, Firebase Hosting) ──► API (Express on Vercel) ──► Firestore / Cloud Storage
                                               │
         Websites read published content ◄─────┘  via  <script> embed · REST · @panelkit/client SDK
```

## Try it locally in one command

Needs Node 20+, Java 11+ and the Firebase CLI (`npm i -g firebase-tools`). Runs entirely on the Firebase emulators, with no real project or keys.

```bash
npm install
npm run demo
```

Open http://localhost:5173 and sign in with `demo@panelkit.test` / `demo-panelkit-2026` (an emulator-only account).
A sample school site is seeded. Open `examples/plain-html/index.html` (pointed at `http://localhost:4000`, site `greenfield-school`) to see a client website update when you publish.
Media uploads need real Cloud Storage and are disabled in the demo.

## What's inside

| Folder | What it is |
| --- | --- |
| `api/` | Express + TypeScript REST API. Public read API (`/v1/sites/:siteId/...`) and authenticated admin API (`/v1/admin/...`). Deploys to Vercel. |
| `dashboard/` | React + Vite admin UI: **live site editor** (click anything on your real website to edit it), content editor, drafts and publishing, version history, media library, team, schema builder, activity log. |
| `embed/` | Dependency-free `embed.js` (~9 KB) that fills `data-cms` elements on any page. Built into `dashboard/public/`. |
| `sdk/` | `@panelkit/client`: typed JS client plus React hooks (`useCollection`, `useSingle`, `live` updates). |
| `firebase/` | Firestore and Storage security rules (with emulator tests), indexes, Hosting config with CSP. |
| `examples/` | Plain HTML, REST `fetch`, and React SDK examples. |

## How publishing works

1. Editors save **drafts**. Drafts are never visible to the public API.
2. **Publish** validates required fields, copies the draft into the entry's `published` snapshot, records a **version**, and writes an **audit** event.
3. Websites read only published snapshots. Responses are CDN-cached for `PUBLIC_CACHE_SECONDS` (default 10s), so changes are live within seconds.
4. Any version can be restored into the draft and re-published. Concurrent edits are caught with optimistic locking (HTTP 409).

## Security model

- **All writes go through the API.** Firestore and Storage rules deny every client write; members can only read their own site's data.
- **Tenant isolation.** Every admin route checks membership of `:siteId`; non-members get 404, not 403, so sites can't be enumerated. Roles: owner > editor; platform admins.
- **Auth.** Firebase ID tokens are verified server-side with revocation checks. Admin routes accept only dashboard origins via CORS.
- **XSS.** Rich text is sanitized on save (allowlist). Links are restricted to http(s), mailto, tel and relative URLs. The embed escapes everything except sanitized rich text.
- **Uploads.** Direct-to-Storage signed URLs with a size cap, an allowlist of MIME types (no SVG), verification after upload, and per-site paths. Nothing touches API disk.
- **Hardening.** Helmet, rate limits, JSON body limits, zod validation on every input, strict CSP on the dashboard, `no-store` on admin responses.
- **No secrets in the repo.** Credentials come from env vars or Application Default Credentials only.

## Deploy

### 1. Firebase project
1. Create a project in the Firebase console. Enable **Authentication → Email/Password**, **Firestore** and **Storage**.
2. Create a **Web app** and copy its config into `dashboard/.env` (see `dashboard/.env.example`).
3. Deploy the rules, indexes and dashboard:
   ```bash
   npm run build
   cd firebase && firebase deploy --only firestore,storage,hosting --project YOUR_PROJECT_ID
   ```
4. Allow the dashboard to upload to the bucket (edit the origin in `firebase/storage-cors.json` first):
   ```bash
   gcloud storage buckets update gs://YOUR_BUCKET --cors-file=firebase/storage-cors.json
   ```

### 2. API on Vercel
1. Create a service-account key for the API in the Google Cloud console. **Do not commit it.** Set these Vercel env vars from it:
   `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, plus `FIREBASE_STORAGE_BUCKET`, `DASHBOARD_URL`, `DASHBOARD_ORIGINS` (see `api/.env.example`).
2. Deploy from `api/`: `vercel deploy --prod`.
3. Put the API URL into `VITE_API_URL` in `dashboard/.env`, rebuild, and redeploy Hosting.

### 3. First admin
```bash
cd api && cp .env.example .env   # fill in the same values as Vercel
npm run create-admin -w api -- you@example.com
```
Sign in, create a site from a starter, add your website's address under **Settings → Allowed websites**, and paste the snippet from **Connect website**.

## Connect a website

```html
<script src="https://YOUR-PANEL.web.app/embed.js" data-site="SITE_ID" data-api="https://YOUR-API.vercel.app" defer></script>

<h1 data-cms="hero" data-field="headline">Fallback text</h1>
<div data-cms="news" data-template="cards" data-limit="3"></div>
<ul data-cms="events"><template><li>{{title}} · {{date:date}}</li></template></ul>
```

Built-in layouts: `list`, `cards`, `gallery`, `marquee`, `faq`. They are themeable with `--pk-accent`, `--pk-radius` and `--pk-gap`.
Or use the REST API directly, or the SDK (`sdk/README.md`).

## Development

```bash
npm run typecheck     # api, dashboard, sdk
npm test              # API (27) + embed (7) tests
npm run test:rules    # Firestore/Storage rules on the emulators
npm run build         # sdk → embed → api → dashboard
```

## Importing existing content

```bash
npm run import -w api -- ./content.json   # see api/scripts/import.ts for the format
```

## Author

Designed and built by **[Shubh Kashyap](https://github.com/shubhkashyap06)**.
