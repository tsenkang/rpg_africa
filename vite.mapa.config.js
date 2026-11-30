import { defineConfig } from 'vite';

/**
 * Build só do mapa 3D (mapa.html → dist-mapa/). Só copia os arquivos que o mapa usa
 * (texturas, árvores 3D e a imagem de referência) — ver tools/build-mapa.mjs.
 */
export default defineConfig({
  base: './',
  publicDir: 'dist-mapa-public',
  build: { outDir: 'dist-mapa', emptyOutDir: true, chunkSizeWarningLimit: 4000, rollupOptions: { input: 'mapa.html' } },
});
