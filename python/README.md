# panelkit-cms

Python package for [PanelKit](https://github.com/shubhkashyap06/Panel-Kit), a headless CMS with a visual dashboard that runs on **your own** Firebase project.

```bash
pip install panelkit-cms
```

Until it is on PyPI, install it straight from GitHub:

```bash
pip install "git+https://github.com/shubhkashyap06/Panel-Kit.git#subdirectory=python"
```

## Set up your own PanelKit

```bash
panelkit create my-cms
```

This runs the same guided setup as `npx create-panelkit` (it needs [Node.js 20+](https://nodejs.org)). It sets up Firebase and Vercel and deploys the dashboard and API as one site. At the end it gives you a one-time link where you create the owner account. Run `panelkit create --help` to see the options, or add `--dry-run` to see every step without changing anything.

## Read content from Python

```python
from panelkit_cms import PanelKit

cms = PanelKit(site_id="my-site", api_url="https://my-cms.vercel.app")

cms.types()                                   # content types and their fields
cms.collection("news", limit=3, sort="-publishedAt")["data"]
for story in cms.all("news"):                 # every item, page by page
    print(story["title"])
cms.entry("news", "abc123")                   # one item, or None
cms.single("home")                            # a single page, or None
```

Only published content is returned, and no key is needed. Errors raise `PanelKitError`, which carries `.status` and `.message`. The package uses only the Python standard library.

From the shell:

```bash
panelkit get my-site news --api https://my-cms.vercel.app --limit 5
```

## License

[Elastic License 2.0](LICENSE): free to use, including for client work. You may not offer PanelKit to others as a hosted or managed service.
