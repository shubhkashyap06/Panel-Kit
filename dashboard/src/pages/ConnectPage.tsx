import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSiteContext } from '@/components/SiteLayout';
import { Segmented } from '@/components/ui/switch';
import { Badge, CodeBlock, PageHeader, SectionTitle } from '@/components/ui/misc';
import { PUBLIC_API_URL as API_URL } from '@/lib/api';
import { FIELD_TYPE_META } from '@/lib/fieldTypes';
import { useTypes } from '@/lib/queries';

type Method = 'embed' | 'rest' | 'sdk';

export function ConnectPage() {
  const { site, siteId, isOwner } = useSiteContext();
  const types = useTypes(siteId);
  const [method, setMethod] = useState<Method>('embed');

  const embedUrl = `${location.origin}${import.meta.env.BASE_URL}embed.js`;
  const collection = types.data?.find((t) => t.kind === 'collection');
  const single = types.data?.find((t) => t.kind === 'single');
  const cId = collection?.id ?? 'news';
  const sId = single?.id ?? 'hero';
  const sField = single?.fields.find((f) => f.type === 'text')?.key ?? 'headline';

  const snippets: Record<Method, { lang: string; code: string }[]> = {
    embed: [
      {
        lang: 'html — once, before </body>',
        code: `<script src="${embedUrl}" data-site="${siteId}" data-api="${API_URL}" defer></script>`,
      },
      {
        lang: 'html — anywhere on the page',
        code: `<!-- A list of ${collection?.name ?? 'items'} as cards -->
<div data-cms="${cId}" data-template="cards" data-limit="3"></div>

<!-- One field from a single page -->
<h1 data-cms="${sId}" data-field="${sField}">Fallback text</h1>

<!-- Your own markup: {{field}} is escaped, {{html:field}} for rich text -->
<ul data-cms="${cId}" data-limit="5">
  <template><li><a href="/news#{{id}}">{{${collection?.fields[0]?.key ?? 'title'}}}</a></li></template>
</ul>`,
      },
    ],
    rest: [
      {
        lang: 'http',
        code: `GET ${API_URL}/v1/sites/${siteId}/types
GET ${API_URL}/v1/sites/${siteId}/content/${cId}?limit=10&offset=0&sort=-publishedAt
GET ${API_URL}/v1/sites/${siteId}/content/${cId}/{entryId}
GET ${API_URL}/v1/sites/${siteId}/single/${sId}`,
      },
      {
        lang: 'javascript',
        code: `const res = await fetch('${API_URL}/v1/sites/${siteId}/content/${cId}?limit=3');
const { data, hasMore } = await res.json();
// data: [{ id, ...fields, _meta: { order, publishedAt } }]`,
      },
    ],
    sdk: [
      { lang: 'bash', code: 'npm install @panelkit/client' },
      {
        lang: 'javascript',
        code: `import { createClient } from '@panelkit/client';

const cms = createClient({ siteId: '${siteId}', apiUrl: '${API_URL}' });

const { data } = await cms.collection('${cId}', { limit: 3 });
const hero = await cms.single('${sId}');`,
      },
      {
        lang: 'tsx — React',
        code: `import { PanelKitProvider, useCollection, useSingle } from '@panelkit/client/react';

<PanelKitProvider siteId="${siteId}" apiUrl="${API_URL}">
  <App />
</PanelKitProvider>

function News() {
  const { data, loading } = useCollection('${cId}', { limit: 3, live: true });
  if (loading) return null;
  return data.map((item) => <article key={item.id}>{item.${collection?.fields[0]?.key ?? 'title'}}</article>);
}`,
      },
    ],
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Developer"
        title="Connect your website"
        description="Pick whichever fits your site. Content updates appear within seconds of publishing — no redeploys."
      />

      <div className="card mb-6 flex items-start gap-3 px-4 py-3 text-sm">
        {site.allowedOrigins.length ? (
          <>
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" />
            <div className="min-w-0 flex-1">
              <span className="font-medium">Allowed websites: </span>
              <span className="text-ink-2">{site.allowedOrigins.join(', ')}</span>
            </div>
          </>
        ) : (
          <>
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" />
            <div className="min-w-0 flex-1 text-ink-2">
              <span className="font-medium text-ink">No website address added yet.</span> Browsers will block your content until you add your site’s address.
            </div>
          </>
        )}
        {isOwner && <Link to={`/s/${siteId}/settings`} className="shrink-0 text-ink-2 underline-offset-4 hover:text-ink hover:underline">Edit</Link>}
      </div>

      <Segmented
        value={method}
        onChange={setMethod}
        className="mb-4"
        options={[
          { value: 'embed', label: 'Script tag' },
          { value: 'rest', label: 'REST API' },
          { value: 'sdk', label: 'JavaScript SDK' },
        ]}
      />
      <p className="mb-4 text-sm text-ink-2">
        {method === 'embed' && 'Best for plain HTML, WordPress, Wix custom code or any site where you can paste HTML.'}
        {method === 'rest' && 'Read-only JSON over HTTPS. Use from any language or framework.'}
        {method === 'sdk' && 'Typed helpers for JavaScript and React, with optional live updates.'}
      </p>
      <div className="space-y-3">
        {snippets[method].map((s) => <CodeBlock key={s.lang + s.code.length} language={s.lang} code={s.code} />)}
      </div>

      <SectionTitle>Content reference</SectionTitle>
      <div className="card divide-y divide-line/[0.06]">
        {types.data?.map((t) => (
          <details key={t.id} className="group px-4 py-3">
            <summary className="flex cursor-pointer list-none items-center gap-3 text-sm">
              <span className="font-mono font-medium">{t.id}</span>
              <span className="text-ink-3">{t.name}</span>
              <Badge className="ml-auto">{t.kind === 'single' ? `/single/${t.id}` : `/content/${t.id}`}</Badge>
            </summary>
            <table className="mt-3 w-full text-left text-xs">
              <thead className="text-ink-3"><tr><th className="pb-1 font-medium">Key</th><th className="pb-1 font-medium">Type</th><th className="pb-1 font-medium">Label</th></tr></thead>
              <tbody>
                {t.fields.map((f) => (
                  <tr key={f.key} className="border-t border-line/[0.05]">
                    <td className="py-1.5 font-mono">{f.key}</td>
                    <td className="py-1.5 text-ink-2">{FIELD_TYPE_META[f.type].label}</td>
                    <td className="py-1.5 text-ink-2">{f.label}{f.required ? ' *' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ))}
        {!types.data?.length && <p className="px-4 py-3 text-sm text-ink-3">No content types yet.</p>}
      </div>
    </div>
  );
}
