import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { parse, splitReducedMotion, values } from '../design/testReading';
import type { Outcome } from '../schedule/scheduler';
import type { ReviewGame } from '../schedule/stage';
import { deck, elements, keys, props, ready, shown, stylesheets } from './fixtures';
// The hidden-text readers, apart so the line above fits.
import { stripHidden, stripUnseen } from './fixtures';
import { levelRounds } from './rounds';
import { buttons } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, M14 14.3b-3 "Level rows: tap a row" (plan.md v2 step 1). request.md:15 "make this new
// home screen with rounds … Each round the different levels", :19-20 the approved mock-up (plan.md
// :9-13), :12-14 Sort its own name and colour. Names and decisions are plan.md's; lines in index.md.

type Ready = Extract<TodayState, { status: 'ready' }>;
const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const rowsOf = (state: TodayState) =>
  elements(html(state), 'round-row').filter((row) => row.startsWith('<li'));
const one = (markup: string, cls: string) => elements(markup, cls)[0] ?? '';
const classOf = (markup: string) => /^<\w+\b[^>]*\bclass="([^"]*)"/.exec(markup)?.[1];
const ariaHidden = (markup: string) => /^<\w+\b[^>]*\baria-hidden="true"/.test(markup);

/** What VoiceOver reads (aria-hidden cut); shown()'s space before a comma is a tag, not speech. */
const spoken = (markup: string) => shown(stripHidden(markup)).replace(/\s+,/g, ',');
const seen = (markup: string) => shown(stripUnseen(markup));

const { outside, reduced } = splitReducedMotion(stylesheets());
const css = (selector: string, property: string, sheet = outside) =>
  values(parse(sheet), selector, property).at(-1)?.replace(/\s+/g, ' ');

// Every level fresh: 16 Recognise words with meanings of their own split into Recognise and Sort.
const STORED: Record<string, ReviewGame> = { r: 'choice', b: 'unscramble', c: 'hint', m: 'typing' };
const ks = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
const reviews = [...ks('r', 16), ...ks('b', 5), ...ks('c', 5), ...ks('m', 5)];
const SIX: Ready = {
  ...{ status: 'ready', streak: 0 },
  day: {
    ...{ day: '2026-10-05', reviews, newCards: ks('n', 5), answered: {} },
    games: Object.fromEntries(reviews.map((key) => [key, STORED[key[0]]])),
  },
  cards: [...reviews, ...ks('n', 5)].map((key) => ({
    ...{ key, front: key, back: `meaning ${key}`, tags: [], archived: false, createdAt: 1 },
  })),
};
const LEVELS = [
  ['new', '1', 'meet'],
  ['recognise', '2', 'recognise'],
  ['sort', '⇄', 'sort'],
  ['build', '3', 'build'],
  ['recall', '4', 'recall'],
  ['master', '5', 'master'],
] as const;
const all = (list: string[], o: Outcome) => Object.fromEntries(list.map((k) => [k, o]));
const answering = (state: TodayState, answered: Record<string, Outcome>): Ready => {
  const { day } = state as Ready;
  return { ...(state as Ready), day: { ...day!, answered: { ...day!.answered, ...answered } } };
};
// New words 8 (done, 2 wrong), Recognise 16 (3 answered: now), Master 8 (job-rows' OPEN_THREE).
const THREE = deck(32);
const slice = (from: number) => THREE.slice(from, from + 8).map((c) => c.key);
const threeFresh = ready(THREE, [], { typing: slice(16), newCards: slice(24) }) as Ready;
const [r1, r2] = levelRounds(threeFresh.day!, THREE).map((r) => r.cards.map((c) => c.key));
const OPEN_THREE = answering(threeFresh, {
  ...{ ...all(r1, 'right'), ...all(r1.slice(0, 2), 'wrong'), ...all(r2.slice(0, 3), 'right') },
});
const FRESH_11 = ready(deck(11));
const NINE_OF_11 = answering(ready(deck(11), keys(11)), { k0: 'wrong', k1: 'wrong' });
// Keep going: the day's two words done, an open extra round of 4 new words (a matching board).
const EXTRA_OPEN: Ready = {
  ...{ status: 'ready', cards: deck(6), streak: 1 },
  day: {
    ...{ day: '2026-03-10', reviews: ['k0', 'k1'], newCards: [], extraRounds: [keys(6).slice(2)] },
    answered: { k0: 'right', k1: 'right' },
  },
};
const BOLD = expect.stringMatching(/^(800|bold)$/);
// plan.md :49-50: a 3 px coral ring outside a 2 px gap of card colour (decision 3).
const RING = '0 0 0 2px var(--color-surface), 0 0 0 5px var(--color-primary)';

describe('each open round is one button with its level circle (plan step 1)', () => {
  it('(fixture guard) the day has all six levels, in order', () => {
    expect(levelRounds(SIX.day!, SIX.cards).map((r) => r.level)).toEqual(LEVELS.map(([l]) => l));
  });

  it.each(LEVELS)('%s: its circle holds %s, filled var(--color-level-%s)', (level, mark, fill) => {
    const row = rowsOf(SIX)[LEVELS.findIndex(([l]) => l === level)];
    const circle = one(one(row, 'round-row__button'), 'round-row__circle');
    expect(classOf(circle)).toBe(`round-row__circle round-row__circle--${level}`);
    expect([shown(circle), ariaHidden(circle)]).toEqual([mark, true]);
    expect(css(`.round-row__circle--${level}`, 'background')).toBe(`var(--color-level-${fill})`);
  });

  it("a mark is its level's, not its place: a day of Recognise only starts at 2", () => {
    expect(shown(one(rowsOf(FRESH_11)[0], 'round-row__circle'))).toBe('2');
  });

  it('each li holds one button: circle, name, games, then status; only the first is now', () => {
    const rows = rowsOf(SIX);
    for (const row of rows) {
      const found = elements(row, 'round-row__button');
      expect(found.map((b) => b.slice(0, 7))).toEqual(['<button']);
      const at = ['circle', 'name', 'meta', 'status'].map((p) =>
        found[0].indexOf(`round-row__${p}`),
      );
      expect([at.includes(-1), at]).toEqual([false, [...at].sort((a, b) => a - b)]);
    }
    expect(rows.map((row) => classOf(one(row, 'round-row__button')))).toEqual([
      'round-row__button round-row__button--now',
      ...Array<string>(5).fill('round-row__button'),
    ]);
    expect(parseFloat(css('.round-row__button', 'min-height') ?? '0')).toBeGreaterThanOrEqual(44);
  });

  it('tapping a row starts its round: the fourth (Build) is index 3', () => {
    const onStart = vi.fn();
    const rowButtons = buttons(TodayView({ ...props(SIX), onStart })).filter((b) =>
      String((b.props as { class?: string }).class).startsWith('round-row__button'),
    );
    expect(rowButtons).toHaveLength(6);
    rowButtons[3].props.onClick?.();
    expect(onStart.mock.calls).toEqual([[3]]);
  });

  it.each([
    ['.round-row__button', 'flex', expect.stringMatching(/^1\b/)],
    ['.round-row__circle', 'width', '44px'],
    ['.round-row__circle', 'height', '44px'],
    ['.round-row__circle', 'color', 'var(--color-on-tile)'],
    ['.round-row__circle', 'font-size', 'var(--text-lg)'],
    ['.round-row__circle', 'font-weight', BOLD],
    ['.round-row__circle--master', 'color', 'var(--color-on-accent)'],
    ['.round-row__circle--done', 'background', 'var(--color-success)'],
    ['.round-row__circle--done', 'color', 'var(--color-on-success)'],
    ['.round-row__button--now .round-row__circle', 'box-shadow', RING],
    ['.round-row__button--now .round-row__status', 'color', 'var(--color-primary-ink)'],
    ['.round-row__button--now .round-row__status', 'font-weight', BOLD],
    ['.round-row__status--done', 'color', 'var(--color-success)'],
    ['.round-row__status--done', 'font-weight', BOLD],
    ['.round-row__meta', 'font-size', 'var(--text-sm)'],
    ['.round-row__status', 'font-size', 'var(--text-sm)'],
  ])('%s { %s: %s }', (selector, property, value) => {
    expect(css(selector, property)).toEqual(value);
  });
});

describe('the round to do now, done rounds and Keep going (plan step 1)', () => {
  it.each([
    ['fresh', 'Start ›', FRESH_11],
    ['part-done', 'Continue ›', ready(deck(8), keys(5))],
  ])('%s: "%s" in place of its count, hidden from VoiceOver', (_, cue, state) => {
    const status = one(one(rowsOf(state)[0], 'round-row__button--now'), 'round-row__status');
    expect([seen(status), spoken(status).includes('›')]).toEqual([cue, false]);
  });

  it('a done round is no button: a hidden ✓ circle--done and "9 of 11 right" status--done', () => {
    const [row] = rowsOf(NINE_OF_11);
    const [circle, status] = [one(row, 'round-row__circle'), one(row, 'round-row__status')];
    expect(row).not.toContain('<button');
    expect([classOf(circle), shown(circle), ariaHidden(circle)]).toEqual([
      ...['round-row__circle round-row__circle--done', '✓', true],
    ]);
    expect([classOf(status), seen(status)]).toEqual([
      ...['round-row__status round-row__status--done', '9 of 11 right'],
    ]);
  });

  // plan.md :22-23: Keep going had no ring (its `border: 0` beat it), a pre-existing slip.
  it("a done day's open Keep going round is now: its game icon on circle--new, ring reaches it", () => {
    const button = one(rowsOf(EXTRA_OPEN).at(-1)!, 'round-row__button');
    const circle = one(button, 'round-row__circle');
    expect([classOf(button), classOf(circle)]).toEqual([
      ...['round-row__button round-row__button--now', 'round-row__circle round-row__circle--new'],
    ]);
    expect(circle).toMatch(/<svg\b/);
    const levelRules = parse(outside).filter((r) => r.selectors.some((s) => /circle--/.test(s)));
    expect(levelRules.length).toBeGreaterThan(0);
    expect(levelRules.map((r) => r.body).join(';')).not.toMatch(/(^|[;\s])(box-shadow|border)/);
  });
});

describe('VoiceOver reads each row as one phrase (plan decision 1)', () => {
  it.each([
    ['a fresh day', FRESH_11, ['Start Recognise — Choice · Swipe, 11 cards · 2 min, up next']],
    [
      'New words done, Recognise part-done, Master waiting',
      OPEN_THREE,
      [
        'New words — Matching, done, 6 of 8 right',
        'Continue Recognise — Choice · Swipe, 13 of 16 left · 2 min, up next',
        'Start Master — Typing, 8 cards · 2 min',
      ],
    ],
  ])('%s', (_, state, phrases) => {
    expect(rowsOf(state).map((row) => spoken(one(row, 'round-row__button') || row))).toEqual(
      phrases,
    );
    expect(html(state)).not.toMatch(/<button\b[^>]*round-row__button[^>]*aria-label/);
  });
});

describe('the whole row presses and takes focus (plan decision 6)', () => {
  it('a 2 px dip, none under Reduce Motion, and the focus outline; no node or disc rules left', () => {
    expect(css('.round-row__button:active', 'transform')).toBe('translateY(2px)');
    expect(css('.round-row__button:active', 'transform', reduced)).toBe('none');
    expect(css('.round-row__button:focus-visible', 'outline') ?? '').toMatch(/solid/);
    expect(stylesheets()).not.toMatch(/round-row__(node|disc)/);
  });
});
