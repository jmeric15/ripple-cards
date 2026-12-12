// Fails the build when the installable/offline output is wrong, so CI stops it before deploy.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import process from 'node:process';

const DIST = 'dist';
const APPLE_ICON = 'apple-touch-icon-180x180.png';
// Workbox's own runtime files load the precache list; they aren't in it themselves.
const NOT_PRECACHED = [/^sw\.js$/, /^workbox-.*\.js$/];

// The base path is set once, in vite.config.ts (vite.config.test.ts pins it); this script checks
// that the manifest and index.html agree with the base the manifest declares as its id.
const read = (file) => readFileSync(join(DIST, file), 'utf8');
const listFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [relative(DIST, path)];
  });

function checkManifest(errors, base) {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  const expected = { name: 'Ripple', display: 'standalone', scope: base, start_url: base };
  for (const [key, value] of Object.entries(expected)) {
    if (manifest[key] !== value) {
      errors.push(`manifest.webmanifest: ${key} is ${manifest[key]}, expected ${value}`);
    }
  }
  const icons = manifest.icons ?? [];
  for (const size of ['192x192', '512x512']) {
    if (!icons.some((icon) => icon.sizes === size)) {
      errors.push(`manifest.webmanifest: no ${size} icon`);
    }
  }
  if (!icons.some((icon) => icon.purpose?.includes('maskable'))) {
    errors.push('manifest.webmanifest: no maskable icon');
  }
}

function checkPrecache(errors) {
  const urls = [...read('sw.js').matchAll(/url:\s*"([^"]+)"/g)].map(([, url]) => url);
  const duplicates = urls.filter((url, i) => urls.indexOf(url) !== i);
  if (duplicates.length > 0) {
    // Workbox throws on a URL listed twice, so the service worker would never install.
    errors.push(`sw.js: precache lists ${[...new Set(duplicates)].join(', ')} more than once`);
  }
  const missing = listFiles(DIST).filter(
    (file) => !NOT_PRECACHED.some((pattern) => pattern.test(file)) && !urls.includes(file),
  );
  if (missing.length > 0) {
    errors.push(`sw.js: not precached, so missing offline: ${missing.join(', ')}`);
  }
}

// The theme plugin (src/design/themePlugin.ts) injects these from the design tokens.
function checkTheme(errors) {
  const html = read('index.html');
  const manifest = JSON.parse(read('manifest.webmanifest'));
  const themeColor = (scheme) =>
    new RegExp(
      `<meta name="theme-color" content="([^"]+)" media="\\(prefers-color-scheme: ${scheme}\\)"`,
    ).exec(html)?.[1];
  const light = themeColor('light');
  if (light !== manifest.background_color) {
    errors.push(
      `index.html: light theme-color is ${light}, expected the manifest's ${manifest.background_color}`,
    );
  }
  if (!themeColor('dark')) errors.push('index.html: no dark theme-color');
  if (!/<style>[^<]*--color-background:/.test(html)) {
    errors.push('index.html: no design-token <style> block');
  }
}

function checkHtmlLinks(errors, base) {
  const html = read('index.html');
  for (const href of [`${base}manifest.webmanifest`, `${base}${APPLE_ICON}`]) {
    if (!html.includes(`href="${href}"`)) {
      errors.push(`index.html: no link to ${href}`);
    }
  }
}

const errors = [];
let base;
try {
  base = JSON.parse(read('manifest.webmanifest')).id;
} catch (error) {
  errors.push(`manifest.webmanifest: ${error.message}`);
}
for (const check of [checkManifest, checkPrecache, checkHtmlLinks, checkTheme]) {
  try {
    check(errors, base);
  } catch (error) {
    errors.push(`${check.name}: ${error.message}`);
  }
}
if (errors.length > 0) {
  console.error(`dist check failed:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log('dist check passed');
