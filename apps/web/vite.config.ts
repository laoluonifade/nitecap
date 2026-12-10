import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// In dev, /api is proxied to the Nest API so the browser stays same-origin.
// The Origin header is dropped so the API's origin allow-list doesn't reject localhost.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        configure: proxy => proxy.on("proxyReq", proxyReq => proxyReq.removeHeader("origin")),
      },
    },
  },
});
