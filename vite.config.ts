import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        clamp: resolve(__dirname, 'clamp.html'),
        debug: resolve(__dirname, 'debug.html'),
        sandbox: resolve(__dirname, 'sandbox.html'),
      },
    },
  },
});
