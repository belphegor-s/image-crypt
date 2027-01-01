import { defineConfig } from 'vite';

export default defineConfig({
  // The polyfill uses fetch, which the content security policy blocks.
  build: { modulePreload: { polyfill: false }, assetsInlineLimit: 0 },
});
