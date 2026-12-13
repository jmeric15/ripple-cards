// The single source of Ripple's look. tokensToCss turns these into CSS variables, themePlugin
// writes the theme-color tags from the palette, and vite.config.ts reads it for the manifest.

const NAVY = '#1b2440';
const CREAM = '#fff6e9';
const CORAL = '#ff6f59';
const TEAL = '#2bb3a3';
const SUNNY = '#ffc94d';

// Pip looks the same in both themes; his eyes, nose and whiskers sit on fur or belly, never the page.
const PIP = { pipFur: '#b06e40', pipBelly: '#f3dcb6', pipInk: NAVY } as const;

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
    // Ghost-button edges need 3:1 on the page; the ring track only needs the arc to stand out on it.
    border: '#9c8a78',
    track: '#f3e6d3',
    success: '#1f7a54',
    danger: '#c23a26',
    // Sunny is 1.43:1 on cream; Pip's sparkles sit on the page, so they need a deeper gold.
    sparkle: '#b07d00',
    // Stats heatmap: heat0 marks an empty day; heat1–3 are one teal hue, light to dark, checked
    // with an ordinal palette validator against the page. heat3 is also the forecast bar colour.
    heat0: '#dcc4a4',
    heat1: '#4fb5a8',
    heat2: '#22887b',
    heat3: '#125a52',
    ...PIP,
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
    border: '#7885b5',
    track: '#3a4670',
    success: '#4cc38a',
    danger: '#ff7a66',
    sparkle: SUNNY,
    heat0: '#3d4a78',
    heat1: '#2f7f78',
    heat2: '#3fb3a4',
    heat3: '#86e3d6',
    ...PIP,
  },
} as const;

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
  // The day-complete confetti's fall.
  celebrate: '1600ms',
  // A slight overshoot: the "playful" in warm & playful.
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  // For values that must not pass their target, like a progress arc (it would wrap past full).
  easeOut: 'cubic-bezier(0.22, 1, 0.36, 1)',
} as const;

// ui-rounded is SF Pro Rounded in Safari; a system face means no web font to download or cache.
export const fontStack = 'ui-rounded, system-ui, sans-serif';
