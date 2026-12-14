/**
 * Pure rendering helpers (no DOM access) so they can be unit-tested.
 * Everything that reaches HTML goes through `esc()` or `safeUrl()`.
 */

export interface PkField { key: string; label: string; type: string }
export interface PkType { id: string; name: string; kind: 'collection' | 'single'; fields: PkField[] }
export type PkItem = Record<string, unknown> & { id: string };

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"'`]/g, (c) => ESC[c]!);
}

/** Only http(s), mailto, tel, anchors and same-site paths survive. */
export function safeUrl(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (s.startsWith('#') || (s.startsWith('/') && !s.startsWith('//'))) return s;
  if (/^(https?:|mailto:|tel:)/i.test(s)) return s;
  return '';
}

export function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);
}

/** Plain text form of any field value. */
export function textOf(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(textOf).filter(Boolean).join(', ');
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.url === 'string') return o.url;
    if (typeof o.label === 'string') return o.label;
  }
  return '';
}

export function formatDate(v: unknown, locale?: string): string {
  const d = new Date(String(v ?? ''));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Fills a user template.
 *   {{key}} / {{a.b}}   escaped text
 *   {{date:key}}        formatted date
 *   {{html:key}}        raw HTML — ONLY for rich-text fields (already sanitized by the API)
 */
export function interpolate(tpl: string, item: PkItem, type?: PkType): string {
  const richKeys = new Set(type?.fields.filter((f) => f.type === 'richtext').map((f) => f.key));
  return tpl.replace(/\{\{\s*(?:(html|date):)?\s*([\w.]+)\s*\}\}/g, (_m, mode: string | undefined, path: string) => {
    const v = getPath(item, path);
    if (mode === 'html') return richKeys.has(path) && typeof v === 'string' ? v : esc(textOf(v));
    if (mode === 'date') return esc(formatDate(v));
    return esc(textOf(v));
  });
}

/** Picks the "obvious" fields of a type for built-in templates. */
export function roles(type: PkType | undefined) {
  const f = type?.fields ?? [];
  const first = (...types: string[]) => f.find((x) => types.includes(x.type))?.key;
  return {
    title: first('text'),
    summary: first('textarea') ?? first('richtext'),
    rich: first('richtext'),
    image: first('image'),
    gallery: first('gallery'),
    date: first('date'),
    link: first('link'),
  };
}

function img(v: unknown, cls: string): string {
  const o = (v ?? {}) as { url?: string; alt?: string };
  const url = safeUrl(o.url);
  return url ? `<img class="${cls}" src="${esc(url)}" alt="${esc(o.alt)}" loading="lazy" decoding="async">` : '';
}

function stripTags(html: unknown): string {
  return String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export const BUILTIN_CSS = `
:host{display:block;--pk-gap:16px;--pk-radius:12px;--pk-accent:currentColor;--pk-muted:color-mix(in srgb,currentColor 60%,transparent);--pk-line:color-mix(in srgb,currentColor 12%,transparent);font:inherit;color:inherit}
*{box-sizing:border-box}
a{color:inherit}
.list{list-style:none;margin:0;padding:0}
.list li{padding:12px 0;border-bottom:1px solid var(--pk-line)}
.list li:last-child{border-bottom:0}
.t{font-weight:600;margin:0}
.m{font-size:.85em;color:var(--pk-muted);margin:2px 0 0}
.s{margin:6px 0 0;color:var(--pk-muted);line-height:1.5}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:var(--pk-gap)}
.card{border:1px solid var(--pk-line);border-radius:var(--pk-radius);overflow:hidden;display:flex;flex-direction:column}
.card .img{width:100%;aspect-ratio:16/10;object-fit:cover;display:block}
.card .b{padding:14px 16px 16px;display:flex;flex-direction:column;gap:2px;flex:1}
.card .more{margin-top:auto;padding-top:10px;font-weight:600;font-size:.9em;text-decoration:none;color:var(--pk-accent)}
.gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:calc(var(--pk-gap)/2)}
.gallery a{display:block;border-radius:calc(var(--pk-radius) - 4px);overflow:hidden}
.gallery .img{width:100%;aspect-ratio:1;object-fit:cover;display:block;transition:transform .3s}
.gallery a:hover .img{transform:scale(1.03)}
.marquee{overflow:hidden;white-space:nowrap;-webkit-mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent);mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent)}
.track{display:inline-flex;animation:pk-scroll var(--pk-speed,30s) linear infinite}
.marquee:hover .track{animation-play-state:paused}
.dup{display:contents}
.item{padding-right:40px}
.item::after{content:"•";margin-left:40px;opacity:.4}
@keyframes pk-scroll{to{transform:translateX(-50%)}}
@media (prefers-reduced-motion:reduce){.marquee{white-space:normal;-webkit-mask-image:none;mask-image:none}.track{animation:none;flex-wrap:wrap}.dup{display:none}}
details{border-bottom:1px solid var(--pk-line);padding:12px 0}
summary{cursor:pointer;font-weight:600;list-style:none}
summary::-webkit-details-marker{display:none}
summary::after{content:"+";float:right;opacity:.5}
details[open] summary::after{content:"–"}
.a{margin-top:8px;line-height:1.6}
:host(.pk-editing) [data-pk-entry]{cursor:pointer}
:host(.pk-editing) [data-pk-entry]:hover{outline:1.5px solid rgba(31,111,92,.85);outline-offset:2px}
`;

export type BuiltinName = 'list' | 'cards' | 'gallery' | 'marquee' | 'faq';

/** Built-in layouts. All output is escaped / URL-checked. */
export function renderBuiltin(name: BuiltinName, items: PkItem[], type: PkType | undefined): string {
  const r = roles(type);
  const title = (it: PkItem) => esc(textOf(r.title ? it[r.title] : ''));
  const date = (it: PkItem) => (r.date ? esc(formatDate(it[r.date])) : '');
  const summary = (it: PkItem) => {
    if (!r.summary) return '';
    const v = it[r.summary];
    const text = r.summary === r.rich ? stripTags(v) : textOf(v);
    return esc(text.length > 220 ? `${text.slice(0, 217)}…` : text);
  };

  switch (name) {
    case 'list':
      return `<ul class="list">${items.map((it) => `<li data-pk-entry="${esc(it.id)}"><p class="t">${title(it)}</p>${date(it) ? `<p class="m">${date(it)}</p>` : ''}${summary(it) ? `<p class="s">${summary(it)}</p>` : ''}</li>`).join('')}</ul>`;
    case 'cards':
      return `<div class="cards">${items.map((it) => {
        const link = r.link ? (it[r.link] as { url?: string; label?: string } | undefined) : undefined;
        const href = safeUrl(link?.url);
        return `<article class="card" data-pk-entry="${esc(it.id)}">${r.image ? img(it[r.image], 'img') : ''}<div class="b"><p class="t">${title(it)}</p>${date(it) ? `<p class="m">${date(it)}</p>` : ''}${summary(it) ? `<p class="s">${summary(it)}</p>` : ''}${href ? `<a class="more" href="${esc(href)}">${esc(link?.label || 'Read more')} →</a>` : ''}</div></article>`;
      }).join('')}</div>`;
    case 'gallery': {
      const images: Array<{ im: unknown; id: string }> = [];
      for (const it of items) {
        if (r.gallery && Array.isArray(it[r.gallery])) images.push(...(it[r.gallery] as unknown[]).map((im) => ({ im, id: it.id })));
        else if (r.image && it[r.image]) images.push({ im: it[r.image], id: it.id });
      }
      return `<div class="gallery">${images.map(({ im, id }) => {
        const url = safeUrl((im as { url?: string })?.url);
        return url ? `<a href="${esc(url)}" target="_blank" rel="noopener" data-pk-entry="${esc(id)}">${img(im, 'img')}</a>` : '';
      }).join('')}</div>`;
    }
    case 'marquee': {
      // Rendered twice and scrolled by -50% so the loop is seamless and text is visible immediately.
      const spans = items.map((it) => `<span class="item" data-pk-entry="${esc(it.id)}">${title(it)}</span>`).join('');
      return `<div class="marquee" role="marquee"><div class="track">${spans}<span class="dup" aria-hidden="true">${spans}</span></div></div>`;
    }
    case 'faq':
      return items.map((it) => {
        const answer = r.rich && typeof it[r.rich] === 'string' ? (it[r.rich] as string) : esc(textOf(r.summary ? it[r.summary] : ''));
        return `<details data-pk-entry="${esc(it.id)}"><summary>${title(it)}</summary><div class="a">${answer}</div></details>`;
      }).join('');
  }
}
