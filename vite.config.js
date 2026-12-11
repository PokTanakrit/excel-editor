import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks: { spreadsheet: ['xlsx'], charts: ['chart.js'] },
      },
    },
  },
});
