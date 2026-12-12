import type { HtmlTagDescriptor, Plugin } from 'vite';
import { palette } from './tokens';
import { tokensToCss } from './tokensToCss';

// 'head' (not 'head-prepend') keeps <meta charset> within the first 1024 bytes, as HTML requires.
const IN_HEAD = 'head' as const;

const themeColor = (scheme: 'light' | 'dark'): HtmlTagDescriptor => ({
  tag: 'meta',
  attrs: {
    name: 'theme-color',
    content: palette[scheme].background,
    media: `(prefers-color-scheme: ${scheme})`,
  },
  injectTo: IN_HEAD,
});

/**
 * Puts the design tokens into index.html: the CSS variables as an inline style (no flash of
 * unstyled colour, nothing extra to precache) and the light and dark theme-color tags.
 */
export function themePlugin(): Plugin {
  return {
    name: 'ripple-theme',
    transformIndexHtml: () => [
      themeColor('light'),
      themeColor('dark'),
      { tag: 'style', children: tokensToCss(), injectTo: IN_HEAD },
    ],
  };
}
