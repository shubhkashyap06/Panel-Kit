/** White-label branding, configured at build time through VITE_BRAND_* variables. */
export const BRAND_NAME = String(import.meta.env.VITE_BRAND_NAME || 'PanelKit');

export function applyBrand() {
  document.title = BRAND_NAME;
  const accent = String(import.meta.env.VITE_BRAND_ACCENT || '').trim();
  const m = /^(\d{1,3})\s+(\d{1,3})%\s+(\d{1,3})%$/.exec(accent);
  if (!m) return;
  const [, h, s, l] = m.map(Number) as [number, number, number, number];
  const style = document.createElement('style');
  style.textContent = `
    :root { --accent: ${h} ${s}% ${l}%; --accent-soft: ${h} ${Math.min(s, 45)}% 93%; }
    .dark { --accent: ${h} ${Math.max(s - 8, 20)}% ${Math.min(Math.max(l + 20, 45), 62)}%; --accent-soft: ${h} 30% 16%; }
  `;
  document.head.appendChild(style);
}
