import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative base ensures assets work at root domains (innerliberty.com),
  // GitHub Pages subpaths (/glh-summary/), and demo preview subpaths (/glh-summary/previews/<branch>/).
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    sourcemap: false,
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['src/__tests__/**/*.test.{ts,tsx}'],
  },
});
