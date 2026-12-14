import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { parse, values } from '../design/testReading';
import { tokensToCss } from '../design/tokensToCss';
import { deck, elements, props, ready, shown, stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 2 (round rows). plan.md Design: "each round is a row card (ListRow): a
// 44px rounded badge in the game's colour with a white game icon, two text lines ... and a compact
// Start button on the right. A finished round: neutral badge with ✓, meta "done · Multiple
// choice", no button." Assumptions: row text with tags stripped stays "Round 1 — 5 left ·
// Matching pairs"; Start keeps aria-label "Start round N". request.md: keep VoiceOver labels.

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
  return { tag: m![0].slice(0, m![0].indexOf('>') + 1), game: m![1], inner: m![2] };
};

// 24 distinct cards → three rounds of 8: choice, typing and matching, in an order that shifts by
// day (rounds.ts), so rows are matched to games by their own text, never by position. One back for
// all → flip takes multiple choice's place.
const THREE = deck(24);
const FLIP = deck(24, { sameBack: true });
const LABELS = {
  choice: 'Multiple choice',
  typing: 'Typing',
  matching: 'Matching pairs',
  flip: 'Flip cards',
} as const;
const rowFor = (cards: typeof THREE, game: keyof typeof LABELS) => {
  const row = rowsOf(html(ready(cards))).find((r) => shown(r).includes(LABELS[game]));
  expect(row, `a ${game} row`).toBeDefined();
  return row!;
};
const OPEN_ROW = /^Round (\d) — 8 left · (Multiple choice|Typing|Matching pairs) Start$/;

describe('round rows (plan.md Step 2)', () => {
  it('renders each round as li.round-row inside ul.round-list', () => {
    expect(rowsOf(html(ready(THREE)))).toHaveLength(3);
  });

  it.each([
    ['choice', THREE],
    ['typing', THREE],
    ['matching', THREE],
    ['flip', FLIP],
  ] as const)(
    'an open %s round has its game badge, aria-hidden, with an svg icon',
    (game, cards) => {
      const b = badge(rowFor(cards, game));
      expect(b.game).toBe(game);
      expect(b.tag).toContain('aria-hidden="true"');
      expect(b.inner).toMatch(/<svg\b[\s\S]*<path\b/);
    },
  );

  it('an open row ends with a Start button labelled "Start round N" after its text', () => {
    const row = rowsOf(html(ready(THREE)))[1];
    const button = row.indexOf('<button');
    expect(button).toBeGreaterThan(row.indexOf('Round 2'));
    expect(row.slice(button)).toMatch(/^<button\b[^>]*aria-label="Start round 2"/);
    expect(shown(row)).toMatch(OPEN_ROW);
  });

  it('a done row has ✓ text in its badge, the done meta, and no button', () => {
    const row = rowsOf(
      html(
        ready(
          THREE,
          THREE.slice(0, 8).map((c) => c.key),
        ),
      ),
    )[0];
    const b = badge(row);
    expect(b.tag).toContain('aria-hidden="true"');
    expect(shown(b.inner)).toBe('✓');
    expect(row).not.toContain('<button');
    expect(shown(row)).toMatch(/^✓ Round 1 — done · (Multiple choice|Typing|Matching pairs)$/);
  });

  it('keeps the stripped row text for every game', () => {
    const texts = rowsOf(html(ready(THREE))).map(shown);
    texts.forEach((text, i) => {
      expect(text).toMatch(OPEN_ROW);
      expect(text).toContain(`Round ${i + 1} —`);
    });
    expect(texts.map((t) => OPEN_ROW.exec(t)![2]).sort()).toEqual([
      'Matching pairs',
      'Multiple choice',
      'Typing',
    ]);
    expect(shown(rowFor(FLIP, 'flip'))).toMatch(/^Round \d — 8 left · Flip cards Start$/);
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
