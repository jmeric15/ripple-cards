import preact from '@preact/preset-vite';
import { defineConfig } from 'vitest/config';

// GitHub Pages serves this project site from /<repo-name>/, not from the domain root.
const PAGES_BASE = '/ripple-cards/';

export default defineConfig({
  base: PAGES_BASE,
  plugins: [preact()],
  test: {
    environment: 'node',
  },
});
