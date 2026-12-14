# @panelkit/client

Read published content from a PanelKit website.

```bash
npm install @panelkit/client
```

```js
import { createClient } from '@panelkit/client';

const cms = createClient({ siteId: 'my-site', apiUrl: 'https://api.example.com' });

const { data: news } = await cms.collection('news', { limit: 3, sort: '-publishedAt' });
const hero = await cms.single('hero'); // null until published
```

## React

```tsx
import { PanelKitProvider, useCollection, useSingle, RichText } from '@panelkit/client/react';

<PanelKitProvider siteId="my-site" apiUrl="https://api.example.com">
  <App />
</PanelKitProvider>;

function News() {
  const { data, loading, error } = useCollection<{ title: string; body: string }>('news', { limit: 3, live: true });
  if (loading) return <p>Loading…</p>;
  if (error) return null;
  return data.map((n) => (
    <article key={n.id}>
      <h2>{n.title}</h2>
      <RichText html={n.body} />
    </article>
  ));
}
```

`live: true` polls every 15 seconds (and when the tab regains focus), so published edits appear without a reload.

Rich-text fields are sanitized by the PanelKit API when saved, so `RichText` can render them directly.
