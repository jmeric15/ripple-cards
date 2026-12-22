import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { parse, values } from '../design/testReading';
import { tokensToCss } from '../design/tokensToCss';
import { deck, elements, props, ready, shown, stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 2 (round rows), rows as of M4 PR 3b: a numbered badge, "Round N",
// what's left, and the round's games as small icons (aria-hidden) and hidden names. Start keeps
// aria-label "Start round N". request.md: keep VoiceOver labels.

const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const rowsOf = (markup: string) => {
  const lists = elements(markup, 'round-list');
  expect(lists, 'one ul.round-list').toHaveLength(1);
  expect(lists[0]).toMatch(/^<ul\b/);
  return elements(lists[0], 'round-row').filter((r) => r.startsWith('<li'));
};
const badge = (row: string) => {
  const m = /<span\b[^>]*class="[^"]*\bround-row__badge--(\w+)\b[^"]*"[^>]*>(.*?)<\/span>/.exec(
    row,
  );
  expect(m, `badge in ${row}`).not.toBeNull();
  return { tag: m![0].slice(0, m![0].indexOf('>') + 1), kind: m![1], inner: m![2] };
};

// 32 distinct cards: 16 multiple-choice reviews, 8 typed, 8 new → three rounds of 11, 11 and 10
// (M6's floor of about 10): the first two games in round 1, all three in rounds 2 and 3 (new words
// 4 + 4 in the last two).
const THREE = deck(32);
const FLIP = deck(32, { sameBack: true });
const keysOf = (from: number, n = 8) => THREE.slice(from, from + n).map((c) => c.key);
const GROUPS = { typing: keysOf(16), newCards: keysOf(24) };
const day = (cards: typeof THREE, answered: string[] = []) => ready(cards, answered, GROUPS);
const ROUND_3 = ['k6', 'k9', 'k12', 'k15', 'k18', 'k21', ...keysOf(28, 4)];

describe('round rows (plan.md Step 2, M4)', () => {
  it('renders each round as li.round-row inside ul.round-list', () => {
    expect(rowsOf(html(day(THREE)))).toHaveLength(3);
  });

  it('an open row has its number in a neutral badge and one icon per game, aria-hidden', () => {
    const row = rowsOf(html(day(THREE)))[1];
    const b = badge(row);
    expect([b.kind, shown(b.inner), b.tag.includes('aria-hidden="true"')]).toEqual([
      'number',
      '2',
      true,
    ]);
    const games = elements(row, 'round-row__games')[0];
    expect(games).toContain('aria-hidden="true"');
    expect(games.match(/<svg\b/g)).toHaveLength(3);
  });

  it('an open row ends with a Start button labelled "Start round N" after its text', () => {
    const row = rowsOf(html(day(THREE)))[1];
    const button = row.indexOf('<button');
    expect(button).toBeGreaterThan(row.indexOf('Round 2'));
    expect(row.slice(button)).toMatch(/^<button\b[^>]*aria-label="Start round 2"/);
  });

  it('a done row has ✓ text in its badge, the done meta, and no button', () => {
    const row = rowsOf(html(day(THREE, ROUND_3)))[2];
    expect(shown(badge(row).inner)).toBe('✓');
    expect(row).not.toContain('<button');
    expect(shown(row)).toBe('✓ Round 3 — done , Multiple choice, Typing, New words');
  });

  it('keeps the stripped row text, the games named for VoiceOver', () => {
    expect(rowsOf(html(day(THREE))).map(shown)).toEqual([
      '1 Round 1 — 11 cards , Multiple choice, Typing Start',
      '2 Round 2 — 11 cards , Multiple choice, Typing, New words Start',
      '3 Round 3 — 10 cards , Multiple choice, Typing, New words Start',
    ]);
    expect(shown(rowsOf(html(day(FLIP)))[0])).toBe(
      '1 Round 1 — 11 cards , Flip cards, Typing Start',
    );
  });
});

describe('badge colours come from the game tokens (plan.md Step 1-2)', () => {
  const rules = parse(stylesheets());
  it.each(['choice', 'typing', 'matching', 'flip'])('.round-row__badge--%s', (game) => {
    // tokensToCss kebab-cases gameChoice → --color-game-choice.
    expect(tokensToCss()).toContain(`--color-game-${game}:`);
    const sel = `.round-row__badge--${game}`;
    const bg = [...values(rules, sel, 'background'), ...values(rules, sel, 'background-color')];
    expect(bg.join(' ')).toContain(`var(--color-game-${game})`);
  });
});

describe("a round's number badge (M4)", () => {
  it('takes the neutral round-badge token', () => {
    expect(tokensToCss()).toContain('--color-round-badge:');
    const bg = values(parse(stylesheets()), '.round-row__badge--number', 'background');
    expect(bg.join(' ')).toContain('var(--color-round-badge)');
  });
});
