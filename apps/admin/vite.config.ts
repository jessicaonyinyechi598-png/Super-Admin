import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the admin app runs on :5173 and forwards /api calls to the
// Worker started by `npm run dev:api` (wrangler dev, port 8787).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Codespaces serves the app on https://<name>-5173.app.github.dev. Recent Vite 5.4.x
    // releases reject unknown Host headers, so allow the forwarded-port domains.
    host: true,
    allowedHosts: ['.app.github.dev', '.github.dev'],
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
});
