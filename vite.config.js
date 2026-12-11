import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      output: {
        manualChunks: { spreadsheet: ['xlsx'], charts: ['chart.js'] },
      },
    },
  },
});
