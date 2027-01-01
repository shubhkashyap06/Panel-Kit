<p align="center"><img src="dashboard/public/favicon.svg" width="72" height="72" alt="PanelKit logo"></p>
<h1 align="center">PanelKit</h1>
<p align="center"><a href="https://panelkit-one.vercel.app">Live demo</a> · Made by <a href="https://github.com/shubhkashyap06">Shubh Kashyap</a></p>

PanelKit lets people edit their own website without touching code. You add one script tag to the site, they change text and photos in a dashboard and press **Publish**, and the site updates in seconds. It works with plain HTML, WordPress, Webflow, React or anything else.

One PanelKit can run many websites, each with its own team and content. A school in Patna uses it for its site.

## Connect a website

```html
<script src="https://YOUR-SITE.vercel.app/embed.js" data-site="SITE_ID" data-api="https://YOUR-SITE.vercel.app" defer></script>

<h1 data-cms="hero" data-field="headline">Fallback text</h1>
<div data-cms="news" data-template="cards" data-limit="3"></div>
```

There is also a REST API, a [JavaScript client](sdk/README.md) and a [Python client](python/README.md).

## Try it on your computer

You need Node 22+, Java 25+ and the Firebase CLI (`npm i -g firebase-tools`). It runs on Firebase's local emulators, so no account is needed.

```bash
npm install
npm run demo
```

Open http://localhost:5173 and sign in with `demo@panelkit.test` / `demo-panelkit-2026`. This account only exists on your machine.

## Set up your own

```bash
git clone https://github.com/shubhkashyap06/Panel-Kit
cd Panel-Kit
npm run setup
```

The script creates the Firebase project, deploys everything to your Vercel account and gives you a link to make the owner account. Add `-- --dry-run` to see the steps without changing anything. Doing it by hand is covered in [docs/setup.md](docs/setup.md).

## How the code works

1. An editor saves a **draft** in the dashboard. Drafts are never public.
2. **Publish** checks the required fields, copies the draft to a published version and keeps the old one in the history.
3. The website asks the API for published content. Answers are cached for 10 seconds, so changes show up quickly.

Browsers never write to the database directly. Every change goes through the API, which checks who you are and whether you belong to that site. More in [docs/security.md](docs/security.md).

| Folder | What's in it |
| --- | --- |
| `api/` | Express API: public content and the admin routes |
| `dashboard/` | React dashboard: live editor, drafts, history, media, team |
| `embed/` | The `embed.js` script websites load |
| `sdk/`, `python/` | JavaScript and Python clients |
| `firebase/` | Database and storage security rules |
| `create-panelkit/` | The setup script |
| `examples/` | Sample websites |

Run the tests with `npm test`.

## License

[Elastic License 2.0](LICENSE). Use it for free, including for client work. You can't sell PanelKit itself as a hosted service or remove the license notices.
