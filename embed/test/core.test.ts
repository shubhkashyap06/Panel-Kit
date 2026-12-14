import { describe, expect, it } from 'vitest';
import { esc, interpolate, renderBuiltin, safeUrl, type PkType } from '../src/core';

const type: PkType = {
  id: 'news', name: 'News', kind: 'collection',
  fields: [
    { key: 'title', label: 'Title', type: 'text' },
    { key: 'body', label: 'Body', type: 'richtext' },
    { key: 'cover', label: 'Cover', type: 'image' },
    { key: 'cta', label: 'CTA', type: 'link' },
  ],
};

describe('escaping', () => {
  it('escapes HTML', () => {
    expect(esc('<img src=x onerror=alert(1)>')).toBe('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('blocks dangerous URLs', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('');
    expect(safeUrl(' JavaScript:alert(1)')).toBe('');
    expect(safeUrl('data:text/html,x')).toBe('');
    expect(safeUrl('//evil.com')).toBe('');
    expect(safeUrl('https://ok.com/a')).toBe('https://ok.com/a');
    expect(safeUrl('/about')).toBe('/about');
  });
});

describe('interpolate', () => {
  const item = { id: 'e1', title: '<b>Hi</b>', body: '<p>Rich</p>', cover: { url: 'https://x/y.jpg', alt: 'A' } };

  it('escapes plain fields', () => {
    expect(interpolate('<h2>{{title}}</h2>', item, type)).toBe('<h2>&lt;b&gt;Hi&lt;/b&gt;</h2>');
  });

  it('allows raw HTML only for rich-text fields', () => {
    expect(interpolate('{{html:body}}', item, type)).toBe('<p>Rich</p>');
    expect(interpolate('{{html:title}}', item, type)).toBe('&lt;b&gt;Hi&lt;/b&gt;');
  });

  it('supports dot paths', () => {
    expect(interpolate('{{cover.alt}}|{{cover}}', item, type)).toBe('A|https://x/y.jpg');
  });
});

describe('built-in templates', () => {
  it('never emits unsafe links in cards', () => {
    const html = renderBuiltin('cards', [{ id: '1', title: 'x', cta: { url: 'javascript:alert(1)', label: 'Go' } }], type);
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('class="more"');
  });

  it('escapes titles in every layout', () => {
    for (const name of ['list', 'cards', 'marquee', 'faq'] as const) {
      expect(renderBuiltin(name, [{ id: '1', title: '<script>x</script>' }], type)).not.toContain('<script>');
    }
  });
});

describe('live-edit markers', () => {
  it('tags items with escaped entry ids', () => {
    const html = renderBuiltin('cards', [{ id: 'a"><script>', title: 'x' }], type);
    expect(html).toContain('data-pk-entry="a&quot;&gt;&lt;script&gt;"');
    expect(html).not.toContain('<script>');
  });
});
