import { createRoot } from 'react-dom/client';
import { PanelKitProvider, RichText, useCollection, useSingle } from '@panelkit/client/react';

function Hero() {
  const { data } = useSingle('hero', { live: true });
  if (!data) return null;
  return (
    <header>
      <h1>{data.headline}</h1>
      {data.subheadline && <p>{data.subheadline}</p>}
      {data.cta?.url && <a href={data.cta.url}>{data.cta.label || 'Learn more'}</a>}
    </header>
  );
}

function News() {
  const { data, loading, error } = useCollection('news', { limit: 5, sort: '-publishedAt', live: true });
  if (loading) return <p>Loading…</p>;
  if (error) return <p>Couldn’t load news.</p>;
  if (!data.length) return <p>No news yet.</p>;
  return data.map((n) => (
    <article key={n.id}>
      <h2>{n.title}</h2>
      {n.cover?.url && <img src={n.cover.url} alt={n.cover.alt ?? ''} style={{ maxWidth: '100%', borderRadius: 12 }} />}
      <RichText html={n.body} />
    </article>
  ));
}

createRoot(document.getElementById('root')).render(
  <PanelKitProvider siteId={import.meta.env.VITE_PANELKIT_SITE} apiUrl={import.meta.env.VITE_PANELKIT_API}>
    <Hero />
    <News />
  </PanelKitProvider>,
);
