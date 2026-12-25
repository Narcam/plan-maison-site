import { defineConfig } from 'vitest/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: '/plan-maison-site/',
  plugins: [tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-three': ['three'],
          'vendor-zod': ['zod'],
        },
      },
    },
  },
  test: {
    environment: 'node',
    testTimeout: 15000,
  },
});
