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
// 6.7a: the round's mark (number, game icon or ✓) is its node: a button with an aria-hidden disc
// while open, an aria-hidden span once done.
const node = (row: string) => {
  const m =
    /<(button|span)\b[^>]*class="[^"]*\bround-row__node--(\w+)\b[^"]*"[^>]*>(.*?)<\/\1>/.exec(row);
  expect(m, `node in ${row}`).not.toBeNull();
  return { tag: m![0].slice(0, m![0].indexOf('>') + 1), kind: m![2], inner: m![3] };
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

  it('an open row has its number in its node, and one icon per game, aria-hidden', () => {
    const row = rowsOf(html(day(THREE)))[1];
    const n = node(row);
    expect([n.kind, shown(n.inner), n.inner.includes('aria-hidden="true"')]).toEqual([
      'open',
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

  it('a done row has a ✓ node after the done meta, and no button', () => {
    const row = rowsOf(html(day(THREE, ROUND_3)))[2];
    expect([node(row).kind, shown(node(row).inner)]).toEqual(['done', '✓']);
    expect(row).not.toContain('<button');
    expect(shown(row)).toBe('Round 3 — done , Multiple choice, Typing, New words ✓');
  });

  it('keeps the stripped row text, the games named for VoiceOver', () => {
    expect(rowsOf(html(day(THREE))).map(shown)).toEqual([
      'Round 1 — 11 cards , Multiple choice, Typing 1',
      'Round 2 — 11 cards , Multiple choice, Typing, New words 2',
      'Round 3 — 10 cards , Multiple choice, Typing, New words 3',
    ]);
    expect(shown(rowsOf(html(day(FLIP)))[0])).toBe('Round 1 — 11 cards , Flip cards, Typing 1');
  });
});

// 6.7a: a Keep going round's node takes its game's colour (the number badges are gone).
describe('node colours come from the game tokens (plan.md Step 1-2)', () => {
  const rules = parse(stylesheets());
  it.each(['choice', 'typing', 'matching', 'flip'])('.round-row__node--%s', (game) => {
    // tokensToCss kebab-cases gameChoice → --color-game-choice.
    expect(tokensToCss()).toContain(`--color-game-${game}:`);
    const sel = `.round-row__node--${game}`;
    const bg = [...values(rules, sel, 'background'), ...values(rules, sel, 'background-color')];
    expect(bg.join(' ')).toContain(`var(--color-game-${game})`);
  });
});

// 6.7a review: rules that tie on specificity are decided by order, so read the files as main.tsx
// loads them (base.css, then app.css).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
describe('node rules win in load order', () => {
  const css = read('../design/base.css') + read('../app.css');

  it('Reduce Motion cancels the node press after the press is set', () => {
    // The last press set, so one re-added in app.css (after base.css's Reduce Motion block) fails.
    const press = css.lastIndexOf(
      css.match(/\.round-row__node:active\s*\{\s*transform:\s*translateY/g)?.at(-1) ?? '\0',
    );
    const cancel = css.search(/\.round-row__node:active\s*\{[^}]*transform:\s*none/);
    expect(press).toBeGreaterThan(-1);
    expect(cancel).toBeGreaterThan(press);
  });

  it('a now extra keeps its ring: the now rule follows the game colours', () => {
    const now = css.lastIndexOf('.round-row__node--now {');
    for (const game of ['choice', 'typing', 'matching', 'flip']) {
      expect(now).toBeGreaterThan(css.lastIndexOf(`.round-row__node--${game}`));
    }
  });
});
