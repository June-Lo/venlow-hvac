// The build: esbuild bundles src/main.js into js/ (ESM, split chunks, minified; the kit under assets/ stays
// external and untouched), and index.html is assembled from src/index.src.html with the generated drawings.
import { build } from 'esbuild';
import { rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as svg from './tools/svg.mjs';
import { pages } from './tools/pages.mjs';

rmSync('js', { recursive: true, force: true }); mkdirSync('js');
const r = await build({
  entryPoints: ['src/main.js'],
  outdir: 'js', bundle: true, format: 'esm', splitting: true, minify: true, target: 'es2022',
  external: ['../assets/*'], chunkNames: 'c-[name]-[hash]', metafile: true, legalComments: 'none',
  loader: { '.json': 'json' },
});
for (const [f, o] of Object.entries(r.metafile.outputs)) console.log(f.padEnd(34), (o.bytes / 1024).toFixed(1) + ' KiB');

const today = new Date().toISOString().slice(0, 10);
const parts = {
  plant: svg.plant(), cycle: svg.cycle(), building: svg.building(), psychro: svg.psychro(), trend: svg.trend(), timeline: svg.timeline(today),
  sheet0: svg.sheets[0](), sheet1: svg.sheets[1](), sheet2: svg.sheets[2](), sheet3: svg.sheets[3](),
};
let html = readFileSync('src/index.src.html', 'utf8');
html = html.replace(/<!--@(\w+)-->/g, (m, k) => { if (!(k in parts)) throw new Error('no drawing ' + k); return parts[k]; });
writeFileSync('index.html', html);
writeFileSync('favicon.svg', svg.favicon());
for (const [file, text] of Object.entries(pages)) writeFileSync(file, text);
console.log('index.html', (html.length / 1024).toFixed(1) + ' KiB');
