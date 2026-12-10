import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The browser only talks to this server; API calls are passed on to the Java backend
// (API_URL, e.g. http://127.0.0.1:18080 for the one in Docker).
declare const process: { env: Record<string, string | undefined> };
const api = process.env.API_URL ?? 'http://127.0.0.1:8080';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: api },
      '/ws': { target: api.replace(/^http/, 'ws'), ws: true },
    },
  },
});
