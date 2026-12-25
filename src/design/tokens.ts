// The single source of Ripple's look. tokensToCss turns these into CSS variables, themePlugin
// writes the theme-color tags from the palette, and vite.config.ts reads it for the manifest.

const INK = '#1f2430';
const CORAL = '#f0563f';
const TEAL = '#0e9488';
const GOLD = '#ffc233';
const WHITE = '#ffffff';
const SLATE = '#5f6678';
// Game badges on Today: one colour per game, the same in both themes (white icons, 3:1 or more).
const GAMES = {
  gameChoice: '#2f80ed',
  gameTyping: '#8b5cf6',
  gameMatching: TEAL,
  gameFlip: CORAL,
  // Magenta (white 4.7:1), apart from the other games' and the levels' colours.
  gameUnscramble: '#c026d3',
} as const;
// Word levels: their tiles, Today's rounds and each game's progress bar. The same in both themes but
// Meet, Sort and Master (below). All 3:1 or more on page, card and track; white marks 3:1 or more.
const LEVELS = {
  levelRecognise: '#2f80ed',
  levelBuild: '#8b5cf6',
  levelRecall: TEAL,
} as const;
// White on the level tiles' colours (3:1 or more), the same in both themes.
const ON_TILE = { onTile: WHITE } as const;
// Gold deep enough for 3:1 on white: Pip's sparkles and the light Master level.
const SPARKLE_LIGHT = '#b07d00';
// The darker ledge under a button, so it reads as a key you can press.
const CORAL_EDGE = '#c8432f';
const TEAL_EDGE = '#0a6e65';

// Pip, the brain, looks the same in both themes, and public/icon.svg draws him in these colours.
// His edge is what separates the pale body from the page and the answer tints, so it is dark
// enough for 3:1 on all of them; his eyes and mouth sit on the body, never the page.
const PIP = {
  pipBody: '#ff9db2',
  pipEdge: '#d45a77',
  pipInk: '#3a1d2b',
  pipCheek: '#ff7a90',
  pipShine: '#ffffff',
} as const;

// White on coral (3.4:1) and teal (3.7:1) passes only as large text, so .btn labels are 20px bold
// (base.css); smaller text never sits on them.
export const palette = {
  light: {
    // A light grey page, so white cards stand off it (the redesign's page colour).
    background: '#f6f7fb',
    surface: WHITE,
    text: INK,
    textMuted: SLATE,
    primary: CORAL,
    onPrimary: WHITE,
    secondary: TEAL,
    onSecondary: WHITE,
    primaryEdge: CORAL_EDGE,
    secondaryEdge: TEAL_EDGE,
    // Coral is 2.96:1 on the track; the arc needs 3:1 on it, so it's a shade deeper.
    progress: '#e14b35',
    accent: GOLD,
    // The ✓ on a reached stop's gold node: ink, 9.6:1, in both themes.
    onAccent: INK,
    // Ghost-button edges and round rings need 3:1 on the grey page (3.09:1) and on cards (3.31:1).
    border: '#878d9f',
    track: '#eceef3',
    // Hairline card edges: decoration, so no contrast minimum.
    divider: '#e6e8ee',
    // Mixed thin into card shadows (base.css).
    shadow: INK,
    success: '#157443',
    // The tick on a done round's node: white on the deep light green, ink on the bright dark one.
    onSuccess: WHITE,
    danger: '#b93439',
    onDanger: WHITE,
    dangerEdge: '#8e2529',
    // Tints behind a right or wrong answer; success and danger text stays 4.5:1 on them.
    successSoft: '#e6f6ec',
    // Round done's "levelled up" box; body ink stays 4.5:1 on it.
    goldSoft: '#fff4d6',
    // This week's best-week line: AA on goldSoft (8.5:1), where sparkle is 3.6:1 on white.
    goldInk: '#5c4300',
    dangerSoft: '#fdeaea',
    // Gold is 1.6:1 on white; Pip's sparkles sit on the page, so they need a deeper gold.
    sparkle: SPARKLE_LIGHT,
    // Stats heatmap: heat0 marks an empty day; heat1–3 are one teal hue, light to dark, checked
    // with an ordinal palette validator; tested on the card surface they always sit on (light heat0 is too faint on the grey page). heat3 is also the forecast bar colour.
    heat0: '#cdd2de',
    heat1: '#4fb5a8',
    heat2: '#22887b',
    heat3: '#125a52',
    ...PIP,
    ...GAMES,
    ...LEVELS,
    ...ON_TILE,
    levelMeet: '#6b7280',
    levelSort: '#c026d3',
    levelMaster: SPARKLE_LIGHT,
    // Since you started: a teal tint card (progress), its ink and line 4.5:1 / 3:1 on the tint; the
    // edge is decoration.
    growthTint: '#e8f6f4',
    growthEdge: '#cdeae6',
    growthInk: TEAL_EDGE,
    growthLine: TEAL,
  },
  // Designed, not inverted: a lighter surface and a divider edge show depth; shadows are black,
  // so nothing glows.
  dark: {
    background: '#131722',
    surface: '#1d2331',
    text: '#f2f4f8',
    textMuted: '#a0a8ba',
    primary: CORAL,
    onPrimary: WHITE,
    secondary: TEAL,
    onSecondary: WHITE,
    primaryEdge: CORAL_EDGE,
    secondaryEdge: TEAL_EDGE,
    progress: '#ff6b57',
    accent: GOLD,
    onAccent: INK,
    border: '#6b7590',
    track: '#2a3142',
    divider: '#2d3548',
    shadow: '#000000',
    success: '#4cc38a',
    onSuccess: INK,
    danger: '#ff7a7e',
    // White on this light red is 2.5:1, so dark mode's danger button takes ink.
    onDanger: INK,
    dangerEdge: '#c9555a',
    successSoft: '#173a2a',
    goldSoft: '#3a3014',
    goldInk: '#ffcf5c',
    dangerSoft: '#3d1d22',
    sparkle: GOLD,
    heat0: '#3d4a78',
    heat1: '#2f7f78',
    heat2: '#3fb3a4',
    heat3: '#86e3d6',
    ...PIP,
    ...GAMES,
    ...LEVELS,
    ...ON_TILE,
    // Lighter than light mode's: #6b7280 and #c026d3 are 2.7:1 on the dark track; white stays 3.6:1.
    levelMeet: '#80879a',
    levelSort: '#d04ae0',
    levelMaster: GOLD,
    growthTint: '#13292b',
    growthEdge: '#1d4442',
    growthInk: '#5fd4c8',
    growthLine: '#4fd1c5',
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
  // A flip card turning over: slow enough to read as a card, quick enough not to wait on.
  flip: '400ms',
  // The gap between rows of a new matching board rising in.
  stagger: '40ms',
  // The day-complete confetti's fall.
  celebrate: '1600ms',
  // A slight overshoot: the "playful" in warm & playful.
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  // For values that must not pass their target, like a progress arc (it would wrap past full).
  easeOut: 'cubic-bezier(0.22, 1, 0.36, 1)',
} as const;

// ui-rounded is SF Pro Rounded in Safari; a system face means no web font to download or cache.
export const fontStack = 'ui-rounded, system-ui, sans-serif';
