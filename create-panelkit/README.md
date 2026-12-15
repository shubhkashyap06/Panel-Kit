# create-panelkit

Set up [PanelKit](https://github.com/shubhkashyap06/Panel-Kit) (a headless CMS with a visual dashboard) on **your own** Firebase project and Vercel account:

```bash
npx create-panelkit my-cms
```

It walks you through:

1. **Download**: PanelKit goes into `my-cms/` and gets installed.
2. **Firebase**: sign in, pick or create a project; it creates the web app and the Firestore database and publishes the security rules. You switch on email sign-in in the console and download a service-account key (one click each).
3. **Vercel**: sign in; it creates the project, stores the settings as encrypted environment variables, builds the dashboard and deploys the dashboard and API as one site.
4. **Owner account**: it prints a one-time link (`/setup?token=…`) where you create the first account.

Your content stays in your Firebase project. Nothing is sent anywhere else.

## Options

| Option | |
| --- | --- |
| `--project <id>` | Firebase project to use |
| `--name <name>` | Vercel project name |
| `--key <file>` | Service-account key you already downloaded |
| `--location <id>` | Firestore location for a new database (default `nam5`) |
| `--ref <branch>` | PanelKit version to download (default `main`) |
| `--dry-run` | Show every step and command without changing anything |
| `-y`, `--yes` | Accept the default answers |

Run it inside a PanelKit checkout with no folder argument to use that checkout.

## Cost

It works on free tiers: Firebase **Spark** (uploaded files are stored in Firestore, up to about 800 MB) and Vercel **Hobby**. Vercel Hobby is for non-commercial use, so client work needs Vercel Pro.

## Security

- The service-account key is read into memory and stored only as an encrypted Vercel environment variable. The script writes no secrets to disk, and at the end it offers to delete the downloaded key file.
- The setup link works only until the owner account exists. Public sign-up is switched off; everyone else joins by invitation.

## License

[Elastic License 2.0](LICENSE): free to use, including for client work. You may not offer PanelKit to others as a hosted or managed service.
