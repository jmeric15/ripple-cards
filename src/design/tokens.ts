// The single source of Ripple's look. tokensToCss turns these into CSS variables, and
// vite.config.ts reads the palette for the theme-color tags and the manifest.

const NAVY = '#1b2440';
const CREAM = '#fff6e9';
const CORAL = '#ff6f59';
const TEAL = '#2bb3a3';
const SUNNY = '#ffc94d';

// Coral and teal are too light for white text (2.7:1, 2.6:1), so text on them is navy.
export const palette = {
  light: {
    background: CREAM,
    surface: '#ffffff',
    text: NAVY,
    textMuted: '#5b6380',
    primary: CORAL,
    onPrimary: NAVY,
    secondary: TEAL,
    onSecondary: NAVY,
    // Plain coral is 2.6:1 on cream; graphics need 3:1.
    progress: '#e0533c',
    accent: SUNNY,
    border: '#f3e6d3', // 3.1:1 under the progress arc
    success: '#2f9e6f',
    danger: '#d9452f',
  },
  dark: {
    background: NAVY,
    surface: '#26315a',
    text: CREAM,
    textMuted: '#a8b0c8',
    primary: CORAL,
    onPrimary: NAVY,
    secondary: TEAL,
    onSecondary: NAVY,
    progress: CORAL,
    accent: SUNNY,
    border: '#3a4670',
    success: '#4cc38a',
    danger: '#ff7a66',
  },
} as const;

export type ColorName = keyof typeof palette.light;

export const typeScale = {
  xs: '0.75rem',
  sm: '0.875rem',
  md: '1rem',
  lg: '1.25rem',
  xl: '1.5rem',
  '2xl': '2rem',
  '3xl': '2.75rem',
} as const;

export const space = {
  1: '0.25rem',
  2: '0.5rem',
  3: '0.75rem',
  4: '1rem',
  5: '1.5rem',
  6: '2rem',
  7: '3rem',
  8: '4rem',
} as const;

export const radius = { sm: '0.5rem', md: '0.875rem', lg: '1.25rem', pill: '999px' } as const;

export const motion = {
  fast: '120ms',
  base: '240ms',
  slow: '600ms',
  // A slight overshoot: the "playful" in warm & playful.
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
} as const;

// ui-rounded is SF Pro Rounded in Safari; a system face means no web font to download or cache.
export const fontStack = 'ui-rounded, system-ui, sans-serif';
