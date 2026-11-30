// Monta o pacote só do mapa 3D: copia para dist-mapa-public apenas os arquivos de
// public/ que o mapa usa e roda o Vite com vite.mapa.config.js. Uso: node tools/build-mapa.mjs
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';

const KEEP = ['assets/textures', 'assets/models/oak', 'assets/models/acacia', 'assets/maps'];
rmSync('dist-mapa-public', { recursive: true, force: true });
for (const dir of KEEP) { mkdirSync(`dist-mapa-public/${dir}`, { recursive: true }); cpSync(`public/${dir}`, `dist-mapa-public/${dir}`, { recursive: true }); }
execSync('npx vite build --config vite.mapa.config.js', { stdio: 'inherit' });
rmSync('dist-mapa-public', { recursive: true, force: true });
