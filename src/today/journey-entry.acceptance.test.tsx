import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { parse, values } from '../design/testReading';
import type { StoredCard } from '../storage/db';
import { elements, props, stylesheets } from './fixtures';
import { buttons, classes } from './testVnodes';
import type { TodayState } from './todayActions';
import { screenFor, TodayView } from './TodayScreen';

// Acceptance, plan.md Design "Entry" + Step 1 (TodayScreen.tsx, app.css) with "Changes after plan
// review r1" (C1 sparkle fill, C2 cursor, C4 stems, C5 marker numbers, N1 onJourney optional).
// request.md roadmap 6.8 "Journey screen. From the path's stop"; standing rule: no new motion.
// Steps by hand: 50 cards best 4 → 150 steps → Stream reached, Brook next; no best → 0 steps.
const many = (n: number, best?: 4): StoredCard[] =>
  Array.from({ length: n }, (_, i) => ({
    ...{ key: `k${i}`, front: `k${i}`, back: `b${i}`, tags: [], archived: false, createdAt: 1 },
    ...(best ? { best } : {}),
  }));
const DAY = { day: '2026-03-10', reviews: ['k0'], newCards: [], answered: {} };
const state = (cards: StoredCard[], day = true): TodayState =>
  ({ status: 'ready', day: day ? DAY : undefined, cards, streak: 0 }) as TodayState;
const JOURNEY = { screen: 'journey' } as unknown as Parameters<typeof screenFor>[0];
type ViewProps = Parameters<typeof TodayView>[0];
const view = (s: TodayState, onJourney = () => {}) => ({ ...props(s), onJourney }) as ViewProps;

describe('screenFor journey (plan Design "Mode gains {screen: journey}")', () => {
  it('opens Journey with the cards and day when ready, on a nothing-due day too', () => {
    const cards = many(50, 4);
    expect(screenFor(JOURNEY, state(cards))).toEqual({ name: 'journey', cards, day: DAY });
    const nothingDue = state(many(50, 4), false);
    expect(screenFor(JOURNEY, nothingDue)).toMatchObject({ name: 'journey', day: undefined });
  });

  it.each([
    ['still loading', undefined],
    ['an error', { status: 'error', message: 'boom' } as TodayState],
  ])('falls back to Today when %s', (_, s) => {
    expect(screenFor(JOURNEY, s)).toMatchObject({ name: 'today' });
  });
});

describe("the next stop opens the journey (plan Design 'Entry'; r1 N1)", () => {
  it.each([
    ['a ready day past Stream', state(many(50, 4)), 1],
    ['a nothing-due day past Stream', state(many(50, 4), false), 1],
    ['a new deck (no stop reached)', state(many(3)), 0],
  ])('%s: the next node is the one "Open your journey" button', (_, s, reachedStops) => {
    const onJourney = vi.fn();
    const found = buttons(TodayView(view(s, onJourney))).filter(
      (b) => (b.props as Record<string, unknown>)['aria-label'] === 'Open your journey',
    );
    expect(found).toHaveLength(1);
    expect(classes(found[0] as never)).toEqual(
      expect.arrayContaining(['path-stop__node', 'round-row__node']),
    );
    expect((found[0].props as Record<string, unknown>).type).toBe('button');
    found[0].props.onClick?.();
    expect(onJourney).toHaveBeenCalledTimes(1);
    const html = renderToString(TodayView(view(s)));
    expect(elements(html, 'path-stop--next')[0]).toMatch(/<button\b[^>]*"Open your journey"/);
    const reached = elements(html, 'path-stop--reached');
    expect(reached).toHaveLength(reachedStops);
    for (const li of reached) expect(li).not.toContain('<button');
  });
});

describe('Journey CSS (plan Step 1 app.css; r1 C1, C2, C4, C5)', () => {
  const rules = parse(stylesheets());
  const journey = rules.filter((r) => r.selectors.some((s) => s.includes('.journey-')));

  const SIZE = /font-size\s*:\s*var\(--text-lg\)[\s\S]*font-weight\s*:\s*800\b/;
  it.each([
    ['the bar fill is --color-sparkle', /\.journey-bar/, /background[\w-]*:[^;]*--color-sparkle\)/],
    ['unreached stems are dashed --color-border', /\.journey-/, /dashed[^;]*--color-border\)/],
    [
      'stems below reached stops are --color-success',
      /\.journey-[\w-]*reached/,
      /--color-success\)/,
    ],
    ['marker numbers are --text-lg, weight 800', /\.journey-/, SIZE],
  ])('%s', (_, selector, body) => {
    const ours = journey.filter((r) => r.selectors.some((s) => selector.test(s)));
    expect(ours.filter((r) => body.test(r.body))).not.toEqual([]);
  });

  it('no .journey-* rule animates or transitions (no new motion)', () => {
    expect(journey.length).toBeGreaterThan(1);
    expect(journey.filter((r) => /\b(transition|animation)[\w-]*\s*:/.test(r.body))).toEqual([]);
  });

  it("the next stop's node is no longer cursor: default", () => {
    expect(values(rules, '.path-stop--next .path-stop__node', 'cursor')).not.toContain('default');
  });
});
