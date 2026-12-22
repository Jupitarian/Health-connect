import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Local dev proxies avoid CORS when talking directly to Oura API v2 and Google Health API v4 from the browser.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '::',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      '/api/oura/oauth': {
        target: 'https://api.ouraring.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/oura/, ''),
      },
      '/api/oura/v2': {
        target: 'https://api.ouraring.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/oura/, ''),
      },
      '/api/google-oauth': {
        target: 'https://oauth2.googleapis.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/google-oauth/, ''),
      },
      '/api/google-health': {
        target: 'https://health.googleapis.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/google-health/, ''),
      },
    },
  },
});
