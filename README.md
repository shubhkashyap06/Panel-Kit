<p align="center"><img src="dashboard/public/favicon.svg" width="72" height="72" alt="PanelKit logo"></p>
<h1 align="center">PanelKit</h1>
<p align="center">Made by <a href="https://github.com/shubhkashyap06">Shubh Kashyap</a></p>

A multi-tenant headless CMS you can connect to **any** website: plain HTML, WordPress, Webflow, React, Next.js, anything.
Editors change content in a clean dashboard, press **Publish**, and the live site updates within seconds. No redeploys.

```
 ┌────────── one Vercel deployment ──────────┐
 │ Dashboard (React)  ──►  API (Express)      │ ──►  your Firebase project (Auth, Firestore)
 └──────────────────────────┬─────────────────┘
   Websites read published content ◄┘  via  <script> embed · REST · JS SDK · Python
```

## Set up your own in 5 minutes

You need Node 20+ and free Firebase and Vercel accounts. Then run:

```bash
npx create-panelkit my-cms
# or, from Python:
pip install "git+https://github.com/shubhkashyap06/Panel-Kit.git#subdirectory=python"
panelkit create my-cms
```

The setup command signs you in to Firebase and Vercel, then:

- creates or picks a Firebase project, its web app and its Firestore database;
- publishes the security rules;
- stores the settings as encrypted Vercel environment variables;
- deploys the dashboard and API together as **one site**.

It asks you to do only two clicks in the Firebase console: switch on email sign-in, and download a service-account key. At the end it prints a one-time link, `https://your-site.vercel.app/setup?token=…`, where you create the owner account. After that you invite your team from the dashboard.

The free tiers are enough: Firebase **Spark** (uploaded files are stored in Firestore) and Vercel **Hobby**. Hobby is for non-commercial use, so client work needs Vercel Pro. Add `--dry-run` to see every step without changing anything; `create-panelkit/README.md` lists all the options.

## Try it locally in one command

Needs Node 22+, Java 25+ and the Firebase CLI (`npm i -g firebase-tools`). Runs entirely on the Firebase emulators, with no real project or keys.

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
| `api/` | Express + TypeScript REST API. Public read API (`/v1/sites/:siteId/...`) and authenticated admin API (`/v1/admin/...`). Deploys to Vercel and serves the dashboard from the same address. |
| `dashboard/` | React + Vite admin UI: **live site editor** (click anything on your real website to edit it), content editor, drafts and publishing, version history, media library, team, schema builder, activity log. |
| `embed/` | Dependency-free `embed.js` (~9 KB) that fills `data-cms` elements on any page. Built into `dashboard/public/`. |
| `sdk/` | `@panelkit/client`: typed JS client plus React hooks (`useCollection`, `useSingle`, `live` updates). |
| `create-panelkit/` | The `npx create-panelkit` setup command (no dependencies). |
| `python/` | `panelkit-cms` pip package: a Python content client plus the `panelkit create` command. |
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
- **First-run setup.** The `/setup` screen needs `SETUP_TOKEN` (compared in constant time, rate-limited) and closes once an owner exists. Public sign-up is switched off; everyone else joins by invitation.
- **No secrets in the repo.** Credentials come from env vars or Application Default Credentials only.

## Manual setup

`npx create-panelkit` does all of this for you. To do it by hand:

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

## Connect a website

```html
<script src="https://YOUR-SITE.vercel.app/embed.js" data-site="SITE_ID" data-api="https://YOUR-SITE.vercel.app" defer></script>

<h1 data-cms="hero" data-field="headline">Fallback text</h1>
<div data-cms="news" data-template="cards" data-limit="3"></div>
<ul data-cms="events"><template><li>{{title}} · {{date:date}}</li></template></ul>
```

Built-in layouts: `list`, `cards`, `gallery`, `marquee`, `faq`. They are themeable with `--pk-accent`, `--pk-radius` and `--pk-gap`.
Or use the REST API directly, the JS SDK (`sdk/README.md`), or Python:

```python
from panelkit_cms import PanelKit

cms = PanelKit(site_id="SITE_ID", api_url="https://YOUR-SITE.vercel.app")
for story in cms.collection("news", limit=3)["data"]:
    print(story["title"])
```

## Development

```bash
npm run typecheck     # api, dashboard, sdk
npm test              # API + embed tests
npm run test:python   # Python package
npm run setup -- --dry-run   # walk through the setup command without changing anything
npm run test:rules    # Firestore/Storage rules on the emulators
npm run build         # sdk → embed → api → dashboard
```

## Importing existing content

```bash
npm run import -w api -- ./content.json   # see api/scripts/import.ts for the format
```

## License

PanelKit is licensed under the [Elastic License 2.0](LICENSE). In plain words:

- **You can** use it for free, including commercially: run it for your own sites, or set it up for clients as a freelancer or agency. You can also copy it, change it, and share it.
- **You can’t** offer PanelKit itself to others as a hosted or managed CMS service.
- **You can’t** remove or change the license and copyright notices.

For anything else, such as a hosted-service license, contact the author.

## Author

Designed and built by **[Shubh Kashyap](https://github.com/shubhkashyap06)**.
