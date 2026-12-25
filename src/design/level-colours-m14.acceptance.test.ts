import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { palette } from './tokens';
import { tokensToCss } from './tokensToCss';

// Acceptance, 14.3b-1 plan.md Step 1 (six level tokens). Hexes: ripple-m13-16-design.md:36-38 and
// ripple-m13-16-plan.md:100-101 (Meet #6b7280, Recognise #2f80ed, Sort #c026d3, Build #8b5cf6,
// Recall #0e9488, Master #b07d00, gold in dark); request.md:22 Sort "a different colour". The dark
// Meet and Sort hexes are plan.md:29-32's decision (the light ones fall under 3:1 on the dark track).
const NON_TEXT_MIN = 3; // WCAG 1.4.11; white marks are large and bold (ripple-m13-16-plan.md:103)
const LEVELS = [
  ['levelMeet', '#6b7280', '#80879a'],
  ['levelSort', '#c026d3', '#d04ae0'],
  ['levelRecognise', '#2f80ed', '#2f80ed'],
  ['levelBuild', '#8b5cf6', '#8b5cf6'],
  ['levelRecall', '#0e9488', '#0e9488'],
  ['levelMaster', '#b07d00', '#ffc233'],
] as const;
const cases = LEVELS.flatMap(([name, light, dark]) => [
  ['light', name, light] as const,
  ['dark', name, dark] as const,
]);

const colour = (theme: 'light' | 'dark', name: string): string => {
  const hex = (palette[theme] as Record<string, string>)[name];
  expect(hex ?? '', `${theme}.${name} is a #rrggbb token`).toMatch(/^#[0-9a-f]{6}$/i);
  return hex;
};

describe('six level tokens (plan.md:29-36)', () => {
  it.each(cases)('%s %s is %s', (theme, name, hex) => {
    expect(colour(theme, name).toLowerCase()).toBe(hex);
  });

  // plan.md:33-34 "≥ 3:1 on page, card and track in both themes" (page and card for the other four
  // are pinned by level-colours.acceptance.test.ts)
  it.each(cases)('%s %s is at least 3:1 on the track', (theme, name) => {
    const ratio = contrast(colour(theme, name), colour(theme, 'track'));
    expect(ratio).toBeGreaterThanOrEqual(NON_TEXT_MIN);
  });

  // plan.md:32 "both keep white marks ≥ 3.59"; design.md:37 Meet darker "so white text passes"
  it.each(cases.filter(([, name]) => name === 'levelMeet' || name === 'levelSort'))(
    '%s: white (onTile) is at least 3:1 on %s',
    (theme, name) => {
      const ratio = contrast(colour(theme, 'onTile'), colour(theme, name));
      expect(ratio).toBeGreaterThanOrEqual(NON_TEXT_MIN);
    },
  );
});

describe('level CSS variables (plan.md:36)', () => {
  const [light, dark] = tokensToCss().toLowerCase().split('@media (prefers-color-scheme: dark)');

  it.each([
    ['--color-level-meet', '#6b7280', '#80879a'],
    ['--color-level-sort', '#c026d3', '#d04ae0'],
  ])('%s is %s in light and %s in dark', (name, inLight, inDark) => {
    expect(light).toContain(`${name}: ${inLight};`);
    expect(dark).toContain(`${name}: ${inDark};`);
  });
});
