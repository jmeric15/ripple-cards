import { renderToString } from 'preact-render-to-string';
import { h } from 'preact';
import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { Icon } from './Icon';
import { palette } from './tokens';

// Acceptance, plan.md Step 1 (game colours and icons). plan.md Design: "a 44px rounded badge in
// the game's colour with a white game icon"; "badges keep their colours (white icon ≥3:1 on each
// in both themes)". request.md: "Keep everything that works today: ... contrast"; "UI icons copied
// from Phosphor (MIT)".

const GAME_TOKENS = ['gameChoice', 'gameTyping', 'gameMatching', 'gameFlip'] as const;
const THEMES = ['light', 'dark'] as const;
// The icon colour the plan names ("white game icon"): the spec value, not read from code.
const WHITE = '#ffffff';
const NON_TEXT_MIN = 3; // WCAG 1.4.11 non-text contrast

const token = (theme: (typeof THEMES)[number], name: string): string | undefined =>
  (palette[theme] as Record<string, string>)[name];

const cases = THEMES.flatMap((theme) => GAME_TOKENS.map((name) => [theme, name] as const));

describe('game colour tokens (plan.md Step 1)', () => {
  it.each(cases)('%s palette has %s', (theme, name) => {
    expect(token(theme, name)).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it.each(cases)('%s %s: the white icon is at least 3:1 on the badge', (theme, name) => {
    const colour = token(theme, name);
    expect(colour, `${theme}.${name} missing`).toBeDefined();
    expect(contrast(WHITE, colour as string)).toBeGreaterThanOrEqual(NON_TEXT_MIN);
  });

  it.each(cases)('%s %s: the badge is at least 3:1 on the theme surface', (theme, name) => {
    const colour = token(theme, name);
    expect(colour, `${theme}.${name} missing`).toBeDefined();
    expect(contrast(colour as string, palette[theme].surface)).toBeGreaterThanOrEqual(NON_TEXT_MIN);
  });
});

// Unsettled: exact hexes are plan.md Step 1's chosen values (R1-2); a reviewer may move them as
// long as the contrast tests above hold.
describe('Unsettled: exact game colours (plan.md Step 1 values)', () => {
  const WANT = {
    gameChoice: '#2f80ed',
    gameTyping: '#8b5cf6',
    gameMatching: '#0e9488',
    gameFlip: '#f0563f',
  };
  it.each(cases)('%s %s is the planned hex, same in both themes', (theme, name) => {
    expect(token(theme, name)?.toLowerCase()).toBe(WANT[name]);
  });
});

// plan.md Step 1: "Icon.tsx: add list-checks, keyboard, link-simple, cards".
type IconName = Parameters<typeof Icon>[0]['name'];
describe('game icons (plan.md Step 1)', () => {
  it.each(['list-checks', 'keyboard', 'link-simple', 'cards'])('%s renders an svg path', (name) => {
    const html = renderToString(h(Icon, { name: name as IconName }));
    expect(html).toMatch(/^<svg\b/);
    expect(html).toMatch(/<path d="M[^"]+"/);
  });
});

// M4 PR 3b: Today's round-number badge is neutral; its white number is text (4.5:1).
describe('round-number badge token', () => {
  it.each(THEMES)('%s: white numbers at 4.5:1, the badge at 3:1 on the surface', (theme) => {
    const colour = token(theme, 'roundBadge') as string;
    expect(contrast(WHITE, colour)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colour, palette[theme].surface)).toBeGreaterThanOrEqual(NON_TEXT_MIN);
  });
});
