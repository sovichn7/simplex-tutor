// Turns the normal build (dist/) into one self-contained file: ready-to-use/Simplex Tutor.html.
// Everything (JavaScript and CSS) is inlined, so the file opens by double-clicking it,
// works offline, and can be uploaded anywhere as a single file.
// Run with: npm run build:single

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist';
const outDir = 'ready-to-use';
let html = readFileSync(join(dist, 'index.html'), 'utf8');

// Inline the JavaScript. "</script" inside the code would end the tag early, so escape it.
html = html.replace(/<script type="module" crossorigin src="\.\/([^"]+)"><\/script>/g, (_, file) => {
  const js = readFileSync(join(dist, file), 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script type="module">${js}</script>`;
});

// Inline the CSS.
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/([^"]+)">/g, (_, file) => {
  return `<style>${readFileSync(join(dist, file), 'utf8')}</style>`;
});

// Drop the favicon link (it points to a separate file).
html = html.replace(/\s*<link rel="icon"[^>]*>/, '');

if (/src="\.\/|href="\.\//.test(html)) {
  throw new Error('Some files were not inlined; check dist/index.html');
}

mkdirSync(outDir, { recursive: true });
const out = join(outDir, 'Simplex Tutor.html');
writeFileSync(out, html);
console.log(`Wrote ${out} (${Math.round(html.length / 1024)} KB)`);
