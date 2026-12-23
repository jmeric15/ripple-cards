import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { contrast, luminance } from '../design/contrast';
import { decls, parse, splitReducedMotion } from '../design/testReading';
import { palette } from '../design/tokens';
import type { Level } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, elements, props, ready as readyDeck, shown, stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 1 (6.7b stops on the path, the 6.3b line removed) with "Changes after
// plan review r1" (F1/F2 walked-line selectors, F5 reached meta, F6 parity and line halves).
// request.md:39 "put the stops on the path: the last stop reached, and the next one with its steps
// to go. Remove the 6.3b journey line and the duplicate "+N today" in Your words."
// request.md:45-48 path order (last stop reached → rounds → Keep going's extras → next stop, "21
// steps to go"; a <ul> in order for VoiceOver; zig-zag by index; no new animation).
// request.md:53-57 mockup: h2 "Your journey"; gold circle (#ffc233, 3px #b07d00 border, dark ✓);
// next stop a 64px rounded square, radius 20, gold-soft fill, 3px DASHED #b07d00 border, a flag;
// "Brook / Stop 4 · 21 steps to go"; walked line green from the reached stop down.
//
// Steps by hand: a card with best b gives b − 1 steps (archived too); a card with no best gives 0.
// Stops (progress/journey.ts NAMED): Drop 20 (Stop 1), Puddle 60, Stream 120 (Stop 3), Brook 200
// (Stop 4).
const card = (key: string, best?: Level, archived = false): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived, createdAt: 1 },
  ...(best === undefined ? {} : { best }),
});
const many = (n: number, prefix: string, best?: Level, archived = false) =>
  Array.from({ length: n }, (_, i) => card(`${prefix}${i}`, best, archived));

const ready = (
  cards: StoredCard[],
  { record = true, stepsAtStart }: { record?: boolean; stepsAtStart?: number } = {},
): TodayState => ({
  status: 'ready',
  day: record
    ? {
        ...{ day: '2026-03-10', reviews: cards.filter((c) => !c.archived).map((c) => c.key) },
        ...{ newCards: [], answered: {} },
        ...(stepsAtStart === undefined ? {} : { stepsAtStart }),
      }
    : undefined,
  cards,
  streak: 0,
});

const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const listOf = (markup: string) => {
  const lists = elements(markup, 'round-list');
  expect(lists).toHaveLength(1);
  return lists[0];
};
/** Every <li> of the path, in order (no list nests inside a row). */
const items = (markup: string) =>
  listOf(markup)
    .split(/(?=<li\b)/)
    .slice(1);
const liClasses = (li: string) => /^<li\b[^>]*class="([^"]*)"/.exec(li)![1].split(/\s+/);
const kindOf = (li: string) => {
  const c = liClasses(li);
  if (c.includes('path-stop--reached')) return 'reached';
  if (c.includes('path-stop--next')) return 'next';
  return c.includes('round-row') ? 'round' : '?';
};
const stopsOf = (markup: string) => items(markup).filter((li) => kindOf(li) !== 'round');
/** What VoiceOver reads of a row: its text, not the aria-hidden node (shown() keeps every glyph). */
const readOf = (li: string) => shown(elements(li, 'round-row__text')[0] ?? '');
const openTag = (el: string) => el.slice(0, el.indexOf('>') + 1);
const hasPath = (li: string, cls: string) =>
  new RegExp(`<path\\b[^>]*class="[^"]*\\b${cls}\\b`).test(li);
const pathD = (li: string, cls: string) =>
  new RegExp(`<path\\b[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>`)
    .exec(li)?.[0]
    .match(/\bd="([^"]*)"/)?.[1];
const ends = (li: string, cls: string) => {
  const n = pathD(li, cls)?.match(/[\d.]+/g);
  return n ? `${n[0]},${n[1]}→${n.at(-2)},${n.at(-1)}` : '-';
};

// 179 steps: 50 active best 4 (150) + 9 archived best 4 (27) + 1 archived best 3 (2) → Stream
// (Stop 3) reached, Brook (Stop 4) 21 away (request.md:53-57). stepsAtStart 165 → +14 today.
const AT_179 = [...many(50, 'a', 4), ...many(9, 'x', 4, true), card('y', 3, true)];
// 199 steps: 99 best 3 (198) + 1 best 2 (1) → Stream reached, 1 step to Brook.
const AT_199 = [...many(99, 'b', 3), card('c', 2)];
// 19 steps: 19 best 2 → no stop reached, 1 step to Drop.
const AT_19 = many(19, 'r', 2);
// 3 cards never answered → 0 steps → 20 to Drop.
const AT_0 = many(3, 'n');

const PAST_STREAM = ready(AT_179, { stepsAtStart: 165 });
const NEW_DECK = ready(AT_0);
const NOTHING_DUE_179 = ready(AT_179, { record: false });
const NOTHING_DUE_0 = ready(AT_0, { record: false });
// Keep going: the day's two cards done, then an open extra round (pattern of round-path tests).
const dayOf = (state: TodayState) => (state as { day: DayRecord }).day;
const EXTRA_OPEN = (() => {
  const state = readyDeck(deck(8).slice(0, 2), ['k0', 'k1']);
  return { ...state, cards: deck(8), day: { ...dayOf(state), extraRounds: [['k2', 'k3']] } };
})() as TodayState;

describe('stops on the path: order (Step 1 JourneyPath; request.md:39, 45-48)', () => {
  it.each([
    ['a ready day past Stream', PAST_STREAM, 'reached'],
    ['a ready day with no stop reached', NEW_DECK, 'round'],
    ['a day done with an open extra', EXTRA_OPEN, 'round'],
  ])('%s: the path starts at the reached stop (if any) and ends at the next', (_, state, first) => {
    const kinds = items(html(state)).map(kindOf);
    expect(kinds[0]).toBe(first);
    expect(kinds.at(-1)).toBe('next');
    const middle = kinds.slice(first === 'reached' ? 1 : 0, -1);
    expect(middle.length).toBeGreaterThan(0);
    expect(middle.every((k) => k === 'round')).toBe(true);
  });

  it("Keep going's extra round sits before the next stop", () => {
    const rows = items(html(EXTRA_OPEN));
    expect(rows.map(kindOf)).toEqual(['round', 'round', 'next']);
    expect(rows[1]).toMatch(/aria-label="Start extra round 1"/);
  });

  it('a stop is not a round row: its li has path-stop, not round-row', () => {
    const stops = stopsOf(html(PAST_STREAM));
    expect(stops).toHaveLength(2);
    for (const li of stops) {
      expect(liClasses(li)).toContain('path-stop');
      expect(liClasses(li)).not.toContain('round-row');
    }
  });
});

describe('stop text and node (Step 1 stopRow; request.md:39, 47-48, 54-57; plan r1 F5)', () => {
  it.each([
    ['past Stream', PAST_STREAM, ['Stream — Stop 3 · reached', 'Brook — Stop 4 · 21 steps to go']],
    ['a new deck', NEW_DECK, ['Drop — Stop 1 · 20 steps to go']],
    ['1 step to Drop', ready(AT_19), ['Drop — Stop 1 · 1 step to go']],
    [
      '1 step to Brook',
      ready(AT_199),
      ['Stream — Stop 3 · reached', 'Brook — Stop 4 · 1 step to go'],
    ],
  ])('%s: each stop reads "<name> — <meta>" as one list item', (_, state, want) => {
    expect(stopsOf(html(state)).map(readOf)).toEqual(want);
  });

  // 6.8: the next stop's node became the Journey button; the reached stop's stays an aria-hidden span.
  it('a stop is its text (name, hidden " — ", meta), then its node; only the flag is a button', () => {
    const stops = stopsOf(html(PAST_STREAM));
    expect(stops).toHaveLength(2);
    for (const li of stops) {
      const text = elements(li, 'round-row__text')[0];
      expect(text).toBeDefined();
      expect(elements(text, 'round-row__name')).toHaveLength(1);
      expect(elements(text, 'round-row__meta')).toHaveLength(1);
      expect(text).toMatch(/<span\b[^>]*class="visually-hidden"[^>]*> — <\/span>/);
      const node = elements(li, 'path-stop__node')[0] ?? '';
      const next = kindOf(li) === 'next';
      expect(openTag(node)).toMatch(next ? /^<button\b/ : /^<span\b/);
      expect(openTag(node)).toMatch(/\bround-row__node\b/);
      expect(openTag(node)).toMatch(next ? /aria-label="Open your journey"/ : /aria-hidden="true"/);
      expect(li.indexOf('path-stop__node')).toBeGreaterThan(li.indexOf('round-row__text'));
      expect((li.match(/<button\b/g) ?? []).length).toBe(next ? 1 : 0);
      expect(openTag(li)).not.toMatch(/aria-hidden/);
    }
  });

  it('the reached node holds a ✓; the next node a drawn flag (svg), no ✓', () => {
    const stops = stopsOf(html(PAST_STREAM));
    const reached = elements(stops[0] ?? '', 'path-stop__node')[0] ?? '';
    const next = elements(stops.at(-1) ?? '', 'path-stop__node')[0] ?? '';
    expect(shown(reached)).toBe('✓');
    expect(next).toContain('<svg');
    expect(shown(next)).toBe('');
  });
});

describe('zig-zag and line halves (Step 1 PathLink; request.md:47; plan r1 F6)', () => {
  const right = (state: TodayState) =>
    items(html(state)).map((li) => liClasses(li).includes('round-row--right'));

  it('every li alternates by its place, stops included: a reached stop shifts the rounds', () => {
    for (const state of [PAST_STREAM, NEW_DECK, EXTRA_OPEN]) {
      const sides = right(state);
      expect(sides).toEqual(sides.map((_, i) => i % 2 === 1));
    }
    const firstRound = (state: TodayState) =>
      right(state)[items(html(state)).map(kindOf).indexOf('round')];
    expect([firstRound(PAST_STREAM), firstRound(NEW_DECK)]).toEqual([true, false]);
  });

  it.each([
    ['past Stream', PAST_STREAM],
    ['a new deck', NEW_DECK],
    ['an open extra', EXTRA_OPEN],
  ])('%s: first li has no __in, last li no __out, every round has __out', (_, state) => {
    const rows = items(html(state));
    expect(kindOf(rows.at(-1)!)).toBe('next');
    expect(hasPath(rows[0], 'round-row__in')).toBe(false);
    expect(hasPath(rows.at(-1)!, 'round-row__out')).toBe(false);
    for (const li of rows.slice(1)) expect(hasPath(li, 'round-row__in')).toBe(true);
    for (const li of rows.filter((r) => kindOf(r) === 'round'))
      expect(hasPath(li, 'round-row__out')).toBe(true);
  });

  it('each stop draws one aria-hidden svg.round-row__link', () => {
    const stops = stopsOf(html(PAST_STREAM));
    expect(stops).toHaveLength(2);
    for (const li of stops) {
      const svgs = li.match(/<svg\b[^>]*round-row__link[^>]*>/g) ?? [];
      expect(svgs).toHaveLength(1);
      expect(svgs[0]).toContain('aria-hidden="true"');
    }
  });

  // in: top middle (50,0) to the node centre (X,50); out: node centre to bottom middle (50,100)
  it('a nothing-due day past Stream: reached (left, out only) → next (right, in only)', () => {
    const got = items(html(NOTHING_DUE_179)).map(
      (li) => `${ends(li, 'round-row__in')} ${ends(li, 'round-row__out')}`,
    );
    expect(got).toEqual(['- 25,50→50,100', '50,0→75,50 -']);
  });
});

describe('"Your journey" title (Step 1; request.md:54, plan r1 F5)', () => {
  it.each([
    ['a ready day', PAST_STREAM],
    ['a nothing-due day', NOTHING_DUE_179],
  ])('%s: one h2.journey-title "Your journey" before the path', (_, state) => {
    const page = html(state);
    const title = elements(page, 'journey-title');
    expect(title).toHaveLength(1);
    expect(title[0]).toMatch(/^<h2\b/);
    expect(shown(title[0])).toBe('Your journey');
    expect(page.indexOf('journey-title')).toBeLessThan(page.indexOf('round-list'));
  });
});

describe('nothing-due, empty and all-archived days (Step 1 Design; request.md:48)', () => {
  it.each([
    [
      'past Stream',
      NOTHING_DUE_179,
      ['Stream — Stop 3 · reached', 'Brook — Stop 4 · 21 steps to go'],
    ],
    ['at 0 steps', NOTHING_DUE_0, ['Drop — Stop 1 · 20 steps to go']],
  ])('a nothing-due day %s: the path is only the stops; one button, the flag', (_, state, want) => {
    const page = html(state);
    expect(shown(page)).toContain('Nothing due today');
    expect(items(page).map(readOf)).toEqual(want);
    expect(items(page).every((li) => kindOf(li) !== 'round')).toBe(true);
    expect(listOf(page).match(/<button\b[^>]*>/g)).toEqual([
      expect.stringContaining('aria-label="Open your journey"'),
    ]);
  });

  it.each([
    ['an empty deck', ready([], { record: false })],
    ['an all-archived deck with steps', ready(many(30, 'x', 4, true), { stepsAtStart: 0 })],
  ])('%s has no path, no stops and no journey title', (_, state) => {
    const page = html(state);
    for (const cls of ['round-list', 'path-stop', 'journey-title']) expect(page).not.toContain(cls);
    expect(shown(page)).not.toMatch(/steps? to go|Your journey/);
  });
});

describe('the journey line leaves Your words (Step 1 DeckProgress; request.md:39)', () => {
  const words = (state: TodayState) => {
    const found = elements(html(state), 'deck-progress');
    expect(found).toHaveLength(1);
    return found[0];
  };

  it.each([
    ['a ready day that gained 14', PAST_STREAM],
    ['a nothing-due day', NOTHING_DUE_179],
    ['a new deck', NEW_DECK],
  ])('%s: no journey line and no "+N today" in the Your words card', (_, state) => {
    const card = words(state);
    expect(card).not.toContain('deck-progress__journey');
    expect(shown(card)).not.toMatch(/\+\d+ today|steps? to |reached/);
  });

  it('the hero keeps "+14 steps today"', () => {
    const steps = elements(html(PAST_STREAM), 'today-steps');
    expect(steps.map(shown)).toEqual(['+14 steps today']);
  });
});

describe('onAccent token (Step 1 tokens.ts; request.md:55 "dark ✓" on #ffc233)', () => {
  const theme = (t: 'light' | 'dark') => palette[t] as Record<string, string>;
  // WCAG 2.2 SC 1.4.11: the ✓ is a glyph, non-text, 3:1; plan Design: onAccent = INK
  it.each(['light', 'dark'] as const)('%s: onAccent is dark ink, ≥ 3:1 on accent', (t) => {
    expect(theme(t).onAccent).toBe('#1f2430');
    expect(contrast(theme(t).onAccent, theme(t).accent)).toBeGreaterThanOrEqual(3);
    expect(luminance(theme(t).onAccent)).toBeLessThan(luminance(theme(t).accent));
  });
});

describe('stop CSS (Step 1 app.css; plan r1 F1/F2; request.md:54-57)', () => {
  const { outside } = splitReducedMotion(stylesheets());
  const rules = parse(outside);
  const is = (sel: string) => (s: string) => s === sel;
  const on = (match: (s: string) => boolean, prop: string) =>
    decls(rules, match)
      .filter(([p]) => p === prop)
      .map(([, v]) => v);
  const all = (match: (s: string) => boolean) =>
    decls(rules, match)
      .map(([p, v]) => `${p}:${v}`)
      .join(';');

  it.each([
    '.round-row--done .round-row__out',
    '.round-row--done + .round-row .round-row__in',
    '.path-stop--reached .round-row__out',
    '.path-stop--reached + .round-row .round-row__in',
    '.round-row--done + .path-stop .round-row__in',
  ])('walked: %s is solid --color-success', (sel) => {
    expect(on(is(sel), 'stroke')).toContain('var(--color-success)');
    expect(on(is(sel), 'stroke-dasharray')).toContain('none');
  });

  it('no rule greens a stop after a reached stop; no :is() or "+ li" on the path', () => {
    const selectors = rules.flatMap((r) => r.selectors);
    expect(selectors.some((s) => s.includes('.path-stop'))).toBe(true);
    expect(selectors.filter((s) => s.includes('.path-stop--reached + .path-stop'))).toEqual([]);
    const path = selectors.filter((s) => /path-stop|round-row/.test(s));
    expect(path.filter((s) => s.includes(':is(') || /\+ li\b/.test(s))).toEqual([]);
  });

  it(".path-stop shares .round-row's grid rule", () => {
    const shared = rules.find(
      (r) => r.selectors.includes('.round-row') && r.selectors.includes('.path-stop'),
    );
    expect(shared).toBeDefined();
    expect(shared?.body).toMatch(/display\s*:\s*grid/);
  });

  const reachedNode = (s: string) => s.includes('.path-stop--reached') && /__node$/.test(s);
  const nextNode = (s: string) => s.includes('.path-stop--next') && /__node$/.test(s);

  it('the reached node is a gold disc with a 3px sparkle edge and an onAccent ✓', () => {
    const css = all(reachedNode);
    expect(css).toMatch(/background[\w-]*:var\(--color-accent\)/);
    expect(css).toMatch(/(^|;)color:var\(--color-on-accent\)/);
    expect(css).toMatch(/border[\w-]*:[^;]*\b3px\b/);
    expect(css).toMatch(/border[\w-]*:[^;]*var\(--color-sparkle\)/);
    expect(on(reachedNode, 'border-radius')).toContain('50%');
  });

  it('the next node is a 64px square, radius 20px, gold-soft, 3px dashed sparkle edge', () => {
    const css = all(nextNode);
    expect(on(nextNode, 'width')).toContain('64px');
    expect(on(nextNode, 'height')).toContain('64px');
    expect(on(nextNode, 'border-radius')).toContain('20px');
    expect(css).toMatch(/background[\w-]*:var\(--color-gold-soft\)/);
    expect(css).toMatch(/border[\w-]*:[^;]*\b3px\b/);
    expect(css).toMatch(/border[\w-]*:[^;]*\bdashed\b/);
    expect(css).toMatch(/border[\w-]*:[^;]*var\(--color-sparkle\)/);
  });

  it('stops and the title add no animation or transition (request.md:47)', () => {
    const ours = (s: string) => /path-stop|journey-title/.test(s);
    expect(decls(rules, ours)).not.toEqual([]);
    expect(decls(rules, ours).filter(([p]) => /^(transition|animation)/.test(p))).toEqual([]);
  });
});
