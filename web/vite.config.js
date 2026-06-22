import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The dev server proxies API calls to the backend so the browser only ever
// talks to the Vite origin. This avoids cross-origin / public-port issues in
// GitHub Codespaces (the proxy runs inside the container and reaches the
// backend at localhost:4000 directly).
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:4000',
      '/health': 'http://localhost:4000',
    },
  },
});
