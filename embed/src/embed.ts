/**
 * PanelKit embed — fills [data-cms] elements with published content.
 *
 *   <script src="https://YOUR-PANEL/embed.js" data-site="SITE_ID" data-api="https://YOUR-API" defer></script>
 *   <div data-cms="news" data-template="cards" data-limit="3"></div>
 *   <h1 data-cms="hero" data-field="headline">Fallback</h1>
 *
 * If anything fails, the element's original content stays as a fallback.
 *
 * Live editing: when this page is shown inside the PanelKit dashboard's "Live site"
 * view, the dashboard can switch on click-to-edit and stream unsaved drafts in.
 * Messages are accepted ONLY from the dashboard origin (the origin embed.js was
 * served from, or `data-dashboard`) and only from the direct parent frame.
 */
import {
  BUILTIN_CSS, interpolate, renderBuiltin, safeUrl, textOf, type BuiltinName, type PkItem, type PkType,
} from './core';

declare const __PK_DEFAULT_API__: string;

(function () {
  const me = document.currentScript as HTMLScriptElement | null;
  const SITE = me?.dataset.site ?? '';
  const API = (me?.dataset.api || __PK_DEFAULT_API__ || '').replace(/\/$/, '');
  const BUILTINS = new Set<BuiltinName>(['list', 'cards', 'gallery', 'marquee', 'faq']);
  const warn = (...a: unknown[]) => console.warn('[PanelKit]', ...a);

  if (!SITE || !API) {
    warn('Add data-site and data-api to the embed <script> tag.');
    return;
  }

  const DASHBOARD = (() => {
    try { return new URL(me?.dataset.dashboard || me?.src || '').origin; } catch { return ''; }
  })();
  const framed = window.parent !== window;

  const base = `${API}/v1/sites/${encodeURIComponent(SITE)}`;
  let cache = new Map<string, Promise<unknown>>();
  let lastLoad = Date.now();
  let editing = false;
  /** Unsaved drafts streamed from the dashboard, keyed `${typeId}:${entryId}`. */
  const drafts = new Map<string, Record<string, unknown>>();
  const typeNames = new Map<string, string>();

  function get<T>(path: string): Promise<T> {
    let p = cache.get(path);
    if (!p) {
      // While editing, bypass CDN caches so a fresh publish shows immediately.
      const url = editing ? `${base}${path}${path.includes('?') ? '&' : '?'}_pk=${lastLoad}` : base + path;
      p = fetch(url, { credentials: 'omit', cache: editing ? 'no-store' : 'default' }).then((r) => {
        if (!r.ok) throw new Error(`${r.status} for ${path}`);
        return r.json();
      });
      cache.set(path, p);
    }
    return p as Promise<T>;
  }

  const types = () => get<{ data: PkType[] }>('/types').then((r) => {
    r.data.forEach((t) => typeNames.set(t.id, t.name));
    return r.data;
  });

  const withDraft = (typeId: string, id: string, item: PkItem): PkItem => {
    const d = drafts.get(`${typeId}:${id}`);
    return d ? { ...item, ...d, id } : item;
  };

  /** Neutralise unsafe URLs that a site's own template might build from content. */
  function cleanUrls(root: ParentNode) {
    root.querySelectorAll('[href],[src]').forEach((el) => {
      for (const attr of ['href', 'src']) {
        const v = el.getAttribute(attr);
        if (v !== null && !safeUrl(v)) el.removeAttribute(attr);
      }
    });
  }

  function setField(el: HTMLElement, value: unknown, fieldType: string | undefined) {
    if (value == null || value === '') return;
    if (fieldType === 'richtext' && typeof value === 'string') { el.innerHTML = value; return; } // sanitized by the API
    if (typeof value === 'object' && !Array.isArray(value)) {
      const o = value as { url?: string; alt?: string; label?: string };
      const url = safeUrl(o.url);
      if (el instanceof HTMLImageElement) { if (url) el.src = url; el.alt = o.alt ?? ''; return; }
      if (el instanceof HTMLAnchorElement) { if (url) el.href = url; if (o.label) el.textContent = o.label; return; }
      if (fieldType === 'image' && url) {
        const img = document.createElement('img');
        img.src = url; img.alt = o.alt ?? ''; img.loading = 'lazy';
        el.replaceChildren(img);
        return;
      }
    }
    el.textContent = textOf(value);
  }

  /** Renders a <template> once per item, tagging each item's elements with its entry id. */
  function fillTemplate(el: HTMLElement, tpl: HTMLTemplateElement, items: PkItem[], type: PkType, tagEntries: boolean) {
    const out = document.createDocumentFragment();
    for (const it of items) {
      const t = document.createElement('template');
      t.innerHTML = interpolate(tpl.innerHTML, it, type);
      cleanUrls(t.content);
      if (tagEntries) Array.from(t.content.children).forEach((c) => c.setAttribute('data-pk-entry', it.id));
      out.append(t.content);
    }
    el.replaceChildren(tpl, out);
  }

  async function render(el: HTMLElement) {
    const typeId = el.dataset.cms ?? '';
    const tpl = el.querySelector(':scope > template') as HTMLTemplateElement | null;
    el.setAttribute('data-cms-state', 'loading');
    try {
      const type = (await types()).find((t) => t.id === typeId);
      if (!type) throw new Error(`Unknown content type "${typeId}"`);

      if (type.kind === 'single') {
        const res = await get<{ data: PkItem }>(`/single/${encodeURIComponent(typeId)}`).catch((e) => {
          if (drafts.has(`${typeId}:${typeId}`)) return { data: { id: typeId } as PkItem }; // not published yet, but being edited
          throw e;
        });
        const data = withDraft(typeId, typeId, res.data);
        const field = el.dataset.field;
        if (field) {
          setField(el, data[field], type.fields.find((f) => f.key === field)?.type);
        } else if (tpl) {
          fillTemplate(el, tpl, [data], type, false);
        } else {
          warn(`"${typeId}" is a single page — add data-field="..." or a <template>.`);
        }
      } else {
        const q = new URLSearchParams();
        if (el.dataset.limit) q.set('limit', el.dataset.limit);
        if (el.dataset.sort) q.set('sort', el.dataset.sort);
        const res = await get<{ data: PkItem[] }>(`/content/${encodeURIComponent(typeId)}?${q}`);
        const data = res.data.map((it) => withDraft(typeId, it.id, it));

        if (tpl) {
          fillTemplate(el, tpl, data, type, true);
        } else {
          const name = (el.dataset.template ?? 'list') as BuiltinName;
          if (!BUILTINS.has(name)) throw new Error(`Unknown template "${name}"`);
          const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
          root.innerHTML = `<style>${BUILTIN_CSS}</style>${renderBuiltin(name, data, type)}`;
          if (el.dataset.speed) el.style.setProperty('--pk-speed', `${Number(el.dataset.speed) || 30}s`);
        }
      }
      el.setAttribute('data-cms-state', 'ready');
      el.dispatchEvent(new CustomEvent('panelkit:rendered', { bubbles: true }));
    } catch (err) {
      el.setAttribute('data-cms-state', 'error');
      warn(`Couldn't load "${typeId}":`, err instanceof Error ? err.message : err);
    }
  }

  const cmsElements = () => Array.from(document.querySelectorAll<HTMLElement>('[data-cms]'));

  function renderAll() {
    cmsElements().forEach((el) => void render(el));
  }

  function refresh() {
    cache = new Map();
    lastLoad = Date.now();
    renderAll();
  }

  // Keep long-open pages current: refresh when the visitor comes back to the tab.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastLoad > 60_000) refresh();
  });

  (window as unknown as { PanelKit: unknown }).PanelKit = { refresh, version: '1.1.0' };

  /* ───────────────────────── Live editing (dashboard preview) ───────────────────────── */

  function toDashboard(msg: Record<string, unknown>) {
    if (framed && DASHBOARD) window.parent.postMessage({ source: 'panelkit', siteId: SITE, ...msg }, DASHBOARD);
  }

  const EDIT_CSS = `
html.pk-editing [data-cms]{cursor:pointer;outline:1.5px dashed transparent;outline-offset:4px;transition:outline-color .12s}
html.pk-editing [data-cms]:hover{outline-color:rgba(31,111,92,.85)}
html.pk-editing [data-pk-entry]:hover{outline:1.5px solid rgba(31,111,92,.85);outline-offset:2px}
#pk-edit-badge{position:fixed;z-index:2147483647;pointer-events:none;display:none;transform:translateY(calc(-100% - 6px));
  font:500 11px/1 system-ui,-apple-system,sans-serif;letter-spacing:.01em;color:#fff;background:#1f6f5c;
  padding:5px 8px;border-radius:6px;box-shadow:0 4px 14px rgba(0,0,0,.18)}`;
  let badge: HTMLDivElement | null = null;

  function setEditing(on: boolean) {
    if (on === editing) return;
    editing = on;
    document.documentElement.classList.toggle('pk-editing', on);
    cmsElements().forEach((el) => el.classList.toggle('pk-editing', on));
    if (on && !document.getElementById('pk-edit-style')) {
      const style = document.createElement('style');
      style.id = 'pk-edit-style';
      style.textContent = EDIT_CSS;
      document.head.append(style);
      badge = document.createElement('div');
      badge.id = 'pk-edit-badge';
      document.body.append(badge);
    }
    if (!on && badge) badge.style.display = 'none';
    refresh(); // fresh, uncached content while editing
  }

  function hit(e: Event) {
    const path = e.composedPath();
    const cmsEl = path.find((n): n is HTMLElement => n instanceof HTMLElement && n.hasAttribute('data-cms'));
    const entryEl = path.find((n): n is Element => n instanceof Element && n.hasAttribute('data-pk-entry'));
    return { cmsEl, entryId: entryEl?.getAttribute('data-pk-entry') ?? undefined };
  }

  if (framed && DASHBOARD) {
    // Clicks inside CMS areas select content; everything else (e.g. menu links) behaves normally.
    document.addEventListener('click', (e) => {
      if (!editing) return;
      const { cmsEl, entryId } = hit(e);
      if (!cmsEl) return;
      e.preventDefault();
      e.stopPropagation();
      toDashboard({ type: 'select', typeId: cmsEl.dataset.cms, entryId, field: cmsEl.dataset.field });
    }, true);

    document.addEventListener('mouseover', (e) => {
      if (!editing || !badge) return;
      const { cmsEl, entryId } = hit(e);
      if (!cmsEl) { badge.style.display = 'none'; return; }
      const r = cmsEl.getBoundingClientRect();
      const name = typeNames.get(cmsEl.dataset.cms ?? '') ?? cmsEl.dataset.cms;
      badge.textContent = `Edit ${name}${cmsEl.dataset.field ? ` · ${cmsEl.dataset.field}` : entryId ? ' item' : ''}`;
      badge.style.left = `${Math.max(4, r.left)}px`;
      badge.style.top = `${Math.max(26, r.top)}px`;
      badge.style.display = 'block';
    }, true);

    const hideBadge = () => { if (badge) badge.style.display = 'none'; };
    document.documentElement.addEventListener('mouseleave', hideBadge);
    window.addEventListener('scroll', hideBadge, { passive: true });

    window.addEventListener('message', (e) => {
      if (e.source !== window.parent || e.origin !== DASHBOARD) return;
      const m = e.data as { source?: string; type?: string; enabled?: boolean; typeId?: unknown; entryId?: unknown; data?: unknown };
      if (!m || m.source !== 'panelkit') return;
      if (m.type === 'edit') setEditing(!!m.enabled);
      else if (m.type === 'refresh') refresh();
      else if (m.type === 'draft' && typeof m.typeId === 'string' && typeof m.entryId === 'string') {
        const key = `${m.typeId}:${m.entryId}`;
        if (m.data && typeof m.data === 'object') drafts.set(key, m.data as Record<string, unknown>);
        else drafts.delete(key);
        cmsElements().filter((el) => el.dataset.cms === m.typeId).forEach((el) => void render(el));
      }
    });
  }

  /**
   * The site's own pages, read from its menus (nav, header, footer; else every link), so the
   * live editor can offer them in a list. Only same-site pages; files and anchors are skipped.
   */
  function sitePages() {
    const scoped = [...document.querySelectorAll<HTMLAnchorElement>('nav a[href], header a[href], footer a[href]')];
    const links = scoped.length ? scoped : [...document.querySelectorAll<HTMLAnchorElement>('a[href]')];
    const seen = new Set<string>();
    const pages: { path: string; label: string }[] = [];
    for (const a of links) {
      let url: URL;
      try { url = new URL(a.getAttribute('href') ?? '', location.href); } catch { continue; }
      if (url.origin !== location.origin || /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|mp4)$/i.test(url.pathname)) continue;
      const path = url.pathname + url.search;
      if (seen.has(path)) continue;
      seen.add(path);
      const label = (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim();
      pages.push({ path, label: label || path });
      if (pages.length >= 100) break;
    }
    return pages;
  }

  function start() {
    renderAll();
    const onPage = [...new Set(cmsElements().map((el) => el.dataset.cms ?? ''))].filter(Boolean);
    toDashboard({ type: 'hello', path: location.pathname + location.search, title: document.title, types: onPage, pages: sitePages() });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
