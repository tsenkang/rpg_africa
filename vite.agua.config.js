import { defineConfig } from 'vite';

/** Build só da água (agua.html → dist-agua/), sem arquivos de public/. */
export default defineConfig({
  base: './',
  publicDir: false,
  build: { outDir: 'dist-agua', emptyOutDir: true, chunkSizeWarningLimit: 4000, rollupOptions: { input: 'agua.html' } },
});
