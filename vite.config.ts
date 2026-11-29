import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// The client (screen + controller) lives in client/. Two HTML pages = two entry points.
export default defineConfig({
  root: 'client',
  appType: 'mpa',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {
        screen: resolve(__dirname, 'client/index.html'),
        controller: resolve(__dirname, 'client/controller.html'),
      },
    },
  },
});
