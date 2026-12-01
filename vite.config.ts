import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Frontend lives in web/, builds to ./dist which the Worker serves as static assets.
// In dev, /api is proxied to `wrangler dev` on :8788.
export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        // React & co. change only with a dependency update: own file, stays cached (immutable /assets/*) across deploys.
        // antd is left to the default splitting, so the operator's components stay in the lazy chunks.
        manualChunks: (id: string) => (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|@remix-run|@tanstack)\//.test(id) ? 'react' : undefined),
      },
    },
  },
  server: {
    host: true,
    port: 5174,
    proxy: { '/api': { target: 'http://localhost:8788', changeOrigin: true } },
  },
  test: {
    root: '.',
    include: ['worker/**/*.test.ts', 'shared/**/*.test.ts', 'web/src/**/*.test.ts'],
  },
} as any);
