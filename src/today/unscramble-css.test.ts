import { describe, expect, it } from 'vitest';
import { decls, parse, splitReducedMotion, type Rule } from '../design/testReading';
import { stylesheets } from './fixtures';

// Acceptance, plan step 3 (CSS). request.md standing rules: "Reduce Motion is respected, dark mode
// is designed (not inverted), and motion uses transform and opacity only"; roadmap 7.4 "Needs dark
// mode, Reduce Motion, VoiceOver and the matching motion rules". Plan step 3: see index.md.
const { outside, reduced } = splitReducedMotion(stylesheets());
const rules = parse(outside);
const UNSCRAMBLE = (s: string) => s.includes('.unscramble');
const ours = rules.filter((r) => r.selectors.some(UNSCRAMBLE));
const valuesOf = (match: (s: string) => boolean, props: string[]) =>
  decls(rules, match)
    .filter(([p]) => props.includes(p))
    .map(([, v]) => v);

describe('unscramble layout (plan step 3)', () => {
  it.each(['.unscramble__slot', '.unscramble__tile'])('%s is a 44 px target', (selector) => {
    const exact = (s: string) => s === selector;
    expect(valuesOf(exact, ['width', 'min-width'])).toContain('44px');
    expect(valuesOf(exact, ['height', 'min-height'])).toContain('44px');
  });

  // Review round 1: a word is its own flex item, so it moves to the next line whole; nowrap inside
  // it made a word of 6+ slots overflow the card at 320 pt, so it wraps inside only when wider.
  it('wraps tiles in the tray, and keeps each word one flex item that fits the row', () => {
    expect(valuesOf((s) => s === '.unscramble__tray', ['flex-wrap'])).toContain('wrap');
    expect(valuesOf((s) => s === '.unscramble__slots', ['flex-wrap'])).toContain('wrap');
    expect(valuesOf((s) => s === '.unscramble__word', ['max-width'])).toContain('100%');
    expect(valuesOf((s) => s === '.unscramble__word', ['flex-wrap'])).toContain('wrap');
  });

  it('hides a placed tray tile but keeps its space', () => {
    const hidden = (s: string) => s.startsWith('.unscramble__tile[aria-hidden');
    expect(valuesOf(hidden, ['visibility'])).toContain('hidden');
  });
});

describe('unscramble colours follow the themed tokens (plan step 3)', () => {
  // M14 14.3b-1: Spell the word's level colour (magenta is now Sort's)
  it("borders a filled slot in Build's colour", () => {
    const slot = (s: string) => s.startsWith('.unscramble__slot');
    expect(valuesOf(slot, ['border', 'border-color']).join(' ')).toContain(
      'var(--color-level-build)',
    );
  });

  it.each([
    ['--right', 'var(--color-success'],
    ['--wrong', 'var(--color-danger'],
  ])('a %s check takes %s…)', (state, token) => {
    const all = decls(rules, (s) => UNSCRAMBLE(s) && s.includes(state)).map(([, v]) => v);
    expect(all.join(' ')).toContain(token);
  });

  // A literal colour would stay the same in dark mode instead of following the designed palette.
  it('uses no literal colours', () => {
    expect(ours.length).toBeGreaterThan(0);
    const literal = ours.filter((r: Rule) => /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(r.body));
    expect(literal.map((r) => r.selectors.join(', '))).toEqual([]);
  });
});

describe('unscramble motion (plan step 3; standing rules)', () => {
  it('transitions only transform and opacity', () => {
    const moved = decls(ours, UNSCRAMBLE)
      .filter(([p]) => p === 'transition' || p === 'transition-property')
      .flatMap(([, v]) => v.split(/,(?![^(]*\))/).map((seg) => seg.trim().split(/\s+/)[0]));
    expect(moved.filter((p) => p !== 'none' && p !== 'transform' && p !== 'opacity')).toEqual([]);
  });

  it('stills every unscramble animation under Reduce Motion', () => {
    const animated = ours.filter((r) => /(^|[;\s])(animation|transition)(-name)?\s*:/.test(r.body));
    const still = parse(reduced);
    const stilled = (selector: string) =>
      still.some((r) => r.selectors.includes(selector) && /:\s*none/.test(r.body));
    const gaps = animated.flatMap((r) => r.selectors.filter(UNSCRAMBLE)).filter((s) => !stilled(s));
    expect(gaps).toEqual([]);
  });
});
