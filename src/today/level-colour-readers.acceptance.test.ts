import { describe, expect, it } from 'vitest';
import { decls, parse, splitReducedMotion } from '../design/testReading';
import { palette } from '../design/tokens';
import { stylesheets } from './fixtures';

// Acceptance, 14.3b-1 plan.md Step 2: what read the game colours reads the level colours, and the
// game colours go. ripple-m13-16-plan.md:101 "level colours replace the per-game colours
// (`gameUnscramble` and the rest, tokens.ts:17, app.css row discs and progress fill)".
const css = stylesheets();
const rules = parse(splitReducedMotion(css).outside);
// The last value of a property (or its -color longhand) on rules with exactly this selector.
const last = (selector: string, property: string) =>
  decls(rules, (s) => s === selector)
    .filter(([p]) => p === property || p === `${property}-color`)
    .at(-1)?.[1];

// plan.md:12-15 what the user sees, :41-43 the one block of bar fills
describe("each game's bar fills in its level's colour", () => {
  it.each([
    ['choice', 'level-recognise'],
    ['pick', 'level-recognise'],
    ['flip', 'level-recognise'],
    ['swipe', 'level-sort'],
    ['unscramble', 'level-build'],
    ['hint', 'level-recall'],
    ['gap', 'level-recall'],
    ['sentence', 'level-recall'],
    ['typing', 'level-master'],
    ['matching', 'level-meet'],
  ])('.round-progress__fill--%s is var(--color-%s)', (game, token) => {
    expect(last(`.round-progress__fill--${game}`, 'background')).toBe(`var(--color-${token})`);
  });
});

describe('the other game-colour readers take level colours', () => {
  it.each([
    // plan.md:19, :44 Spell the word and Sentence builder's filled slot is Build's violet
    ['.unscramble__slot--filled', 'border-color', 'level-build'],
    // plan.md:20, :46-47 a Keep going disc is New words' grey (the games it can play)
    ['.round-row__node--matching .round-row__disc', 'background', 'level-meet'],
    ['.round-row__node--choice .round-row__disc', 'background', 'level-meet'],
    ['.round-row__node--flip .round-row__disc', 'background', 'level-meet'],
    // plan.md:21, :49 Meet's tiles and chips
    ['.level-tile__count--meet', 'background', 'level-meet'],
    ['.level-chip--meet .level-chip__dot', 'background', 'level-meet'],
    // plan.md:23, :45 the Words and Stats icons keep their hexes, now read from the levels
    ['.btn--shortcut--words .btn--shortcut__icon', 'color', 'level-recognise'],
    ['.btn--shortcut--stats .btn--shortcut__icon', 'color', 'level-build'],
  ])('%s %s is var(--color-%s)', (selector, property, token) => {
    expect(last(selector, property)).toBe(`var(--color-${token})`);
  });
});

// plan.md:50 "`GAMES` and its two spreads go"
describe('the game colours are gone', () => {
  it('no stylesheet reads a --color-game- variable', () => {
    expect(css).not.toContain('--color-game-');
  });

  it.each(['light', 'dark'] as const)('the %s palette has no game* token', (theme) => {
    expect(Object.keys(palette[theme]).filter((name) => name.startsWith('game'))).toEqual([]);
  });
});
