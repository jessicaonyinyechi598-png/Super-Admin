import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the admin app runs on :5173 and forwards /api calls to the
// Worker started by `npm run dev:api` (wrangler dev, port 8787).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
});
