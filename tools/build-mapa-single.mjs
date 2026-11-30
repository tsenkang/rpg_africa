// Gera dist-mapa/mapa-veu-de-areia.html: o mapa 3D inteiro num só arquivo (JS + texturas +
// árvores embutidos), que abre com dois cliques, sem servidor. Rode depois de build-mapa.mjs.
// Uso: node tools/build-mapa.mjs && node tools/build-mapa-single.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const DIST = 'dist-mapa';
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary' };
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));

const assets = {};
for (const file of walk(join(DIST, 'assets'))) {
  const mime = MIME[extname(file)];
  if (!mime) continue; // JS do build entra inline abaixo; .glb.json (cópia base64) e .gitkeep ficam de fora
  const rel = file.slice(DIST.length + 1).replaceAll('\\', '/');
  assets[rel] = `data:${mime};base64,${readFileSync(file).toString('base64')}`;
}
let html = readFileSync(join(DIST, 'mapa.html'), 'utf8');
const m = html.match(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/);
if (!m) throw new Error('script do build não encontrado em mapa.html');
const js = readFileSync(join(DIST, m[1]), 'utf8').replaceAll('</script', '<\\/script');
const data = `<script>window.__MAPA_ASSETS=${JSON.stringify(assets)};</script>`;
html = html.replace(m[0], () => `${data}\n<script type="module">${js}</script>`); // função: o JS tem "$&"/"$1" que o replace interpretaria
writeFileSync(join(DIST, 'mapa-veu-de-areia.html'), html);
console.log(`dist-mapa/mapa-veu-de-areia.html: ${(html.length / 1e6).toFixed(1)} MB, ${Object.keys(assets).length} arquivos embutidos`);
