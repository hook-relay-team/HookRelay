import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// In dev the API is proxied, so cookies stay same-origin (no CORS, no SameSite trouble).
const apiTarget = process.env.VITE_DEV_API_TARGET ?? 'http://localhost:4000';

// Absolute URL for og:image / canonical tags: explicit VITE_SITE_URL, else Vercel's production domain.
process.env.VITE_SITE_URL ??= process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : '';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Never inline assets as data: URLs: the production CSP (font-src 'self') forbids them.
  build: { assetsInlineLimit: 0 },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: { port: 5173, proxy: { '/api': { target: apiTarget, changeOrigin: false } } },
  preview: { port: 5173, proxy: { '/api': { target: apiTarget } } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
