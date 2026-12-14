import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { themePlugin } from './src/design/themePlugin';
import { palette } from './src/design/tokens';
import { iconPreset } from './src/pwa/iconPreset';

// GitHub Pages serves this project site from /<repo-name>/, not from the domain root. It is also
// the manifest id: changing it makes iOS treat the Home Screen app as a new app with empty storage.
const PAGES_BASE = '/ripple-cards/';

export default defineConfig({
  base: PAGES_BASE,
  plugins: [
    preact(),
    themePlugin(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: PAGES_BASE,
        name: 'Ripple',
        short_name: 'Ripple',
        description: 'Personal flashcards with spaced repetition and daily games.',
        display: 'standalone',
        scope: PAGES_BASE,
        start_url: PAGES_BASE,
        background_color: palette.light.background,
        theme_color: palette.light.primary,
      },
      // The PNG icons, apple-touch icon and favicon are generated from the one SVG at build time.
      pwaAssets: {
        image: 'public/icon.svg',
        preset: iconPreset,
        overrideManifestIcons: true,
        // index.html owns the light and dark theme-color tags.
        injectThemeColor: false,
      },
      workbox: {
        // No webmanifest here: the plugin precaches it, and a second entry stops the SW installing.
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    // The day-boundary tests set process.env.TZ mid-run, which worker threads ignore.
    pool: 'forks',
  },
});
