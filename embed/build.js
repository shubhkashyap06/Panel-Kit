// Bundles the embed into one dependency-free, minified IIFE served by Firebase Hosting.
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';

mkdirSync('../dashboard/public', { recursive: true });

await build({
  entryPoints: ['src/embed.ts'],
  outfile: '../dashboard/public/embed.js',
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2018'],
  legalComments: 'none',
  banner: { js: '/*! PanelKit embed */' },
  define: {
    // Optional default API so sites can omit data-api. Set PANELKIT_API_URL at build time.
    __PK_DEFAULT_API__: JSON.stringify(process.env.PANELKIT_API_URL ?? ''),
  },
});

console.log('embed.js → dashboard/public/embed.js');
