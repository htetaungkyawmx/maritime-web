import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The browser only talks to this server; API calls are passed on to the Java backend.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8080' },
      '/ws': { target: 'ws://127.0.0.1:8080', ws: true },
    },
  },
});
