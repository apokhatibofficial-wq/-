import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { protect } from '../shared/src/protect';

// In development the API is proxied under /api so the session cookie is same-origin.
// In production VITE_API_URL points at https://api.medlink.website.
export default defineConfig({
  plugins: [react(), protect()],
  server: {
    port: 5176,
    proxy: {
      '/api': { target: process.env.MEDLINK_API_ORIGIN ?? 'http://localhost:8080', changeOrigin: true, rewrite: p => p.replace(/^\/api/, '') },
    },
  },
  // Fonts stay separate files: the CSP allows fonts from the site itself only, not data: URLs.
  build: { sourcemap: false, assetsInlineLimit: file => (file.endsWith('.woff2') || file.endsWith('.woff') ? false : undefined) },
});
