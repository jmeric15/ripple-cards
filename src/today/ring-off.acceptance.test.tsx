import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { decls, parse } from '../design/testReading';
import type { Level } from '../schedule/stage';
import type { StoredCard } from '../storage/db';
import { elements, props, shown, stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md T1.5a-1 Step 2 "Ring, glow and steps line off the band" and its "Acceptance
// tests (C2)" paragraph. Request: Gate 1 answer "go with your recommendations, remove the path"
// (request.md:100-105, Q-A: remove — path, stops, ring); design note "No river stops"
// (request.md:86).

// Steps by hand: a card with best b gives b − 1. 20 cards at best 2 = 20 steps; a day that started
// at 19 has gained a step and crossed Drop, so main shows "+1 step today" and "You reached Drop".
const AT_20: StoredCard[] = Array.from({ length: 20 }, (_, i) => ({
  ...{ key: `r${i}`, front: `r${i}`, back: `back r${i}`, tags: [], archived: false, createdAt: 1 },
  best: 2 as Level,
}));
const day = (answered: string[], queue = AT_20.map((c) => c.key)): TodayState => ({
  status: 'ready',
  day: {
    ...{ day: '2026-03-10', reviews: queue, newCards: [], stepsAtStart: 19 },
    answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
  },
  cards: AT_20,
  streak: 3,
});
/** 5 of the 20 reviews answered: the band reads "5 of 20". */
const OPEN = day(AT_20.slice(0, 5).map((c) => c.key));
const COMPLETE = day(AT_20.map((c) => c.key));
const NOTHING_DUE = day([], []);

const html = (state: TodayState, celebrate = false) =>
  renderToString(<TodayView {...props(state)} celebrate={celebrate} />);
const one = (page: string, cls: string) => {
  const found = elements(page, cls);
  expect(found, `.${cls}`).toHaveLength(1);
  return found[0];
};
const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;
const rules = parse(stylesheets());

// plan.md:48 Acceptance tests: "Today's markup on open, complete and nothing-due days has none of
// progress-ring, today-hero__glow, today-steps, today-stop". plan.md Step 2: "the band hero loses
// today-hero__ring (ProgressRing, Pip, glow) ... DayGains ('+N steps today', 'You reached X today')
// and its calls go". request.md:104-105 "remove the path" (Q-A: ring and stops go).
describe('no ring, glow or steps line on Today (plan Step 2)', () => {
  it.each([
    ['open', () => html(OPEN)],
    ['complete', () => html(COMPLETE)],
    ['complete, celebrating', () => html(COMPLETE, true)],
    ['nothing due', () => html(NOTHING_DUE)],
  ])('%s day: none of the ring, glow, steps or stop classes', (_, render) => {
    const page = render();
    for (const cls of ['progress-ring', 'today-hero__glow', 'today-steps', 'today-stop']) {
      expect(page, cls).not.toContain(cls);
    }
    expect(shown(page)).not.toMatch(/You reached \w+ today/);
  });
});

// plan.md:15-17 Step 2: 'the count "14 of 30" and "cards today · about N min left" stay and the
// count is no longer aria-hidden (the ring that named it is gone)'. plan.md:48: "on an open
// day today-hero__count isn't aria-hidden and 'N of M' appears once".
// M7 T1.5b-1: the count moved to the Today's job card's head as "5 of 20 cards · about N min left".
// M14 14.4a: the Today line's "15 cards left · N min".
describe('open day: the count is the progress (plan Step 2)', () => {
  it('today-job__count shows "15 cards left" and is not hidden from VoiceOver', () => {
    const counter = one(html(OPEN), 'today-job__count');
    expect(shown(counter)).toMatch(/^15 cards left\b/);
    expect(counter).not.toMatch(/^<[^>]*aria-hidden="true"/);
  });

  it('"15 cards left" appears once, as text, and in no aria-label', () => {
    const page = html(OPEN);
    expect(count(shown(page), '15 cards left')).toBe(1);
    expect(page).not.toMatch(/aria-label="15 cards left"/);
  });

  // M14 14.3b-2: the Start button went (no-start-button.acceptance).
  it('keeps the time left', () => {
    expect(shown(one(html(OPEN), 'today-job__count'))).toMatch(/ · \d+ min$/);
  });
});

// plan.md:17-22 Step 2: '"Day complete!" and its note and the Start button stay'; "Day complete
// keeps the confetti, now bursting from the middle of the hero: .today-hero { position:
// relative } ... its --motion-slow delay (it waited for the ring's fill) is dropped". plan.md:48:
// "on Day complete no count shows, 'Day complete!' does, and the confetti is inside .today-hero".
describe('Day complete (plan Step 2)', () => {
  // M7 T1.5b-1: the hero shows no count; the Today's job card keeps "20 of 20 cards" (the design).
  it('"Day complete!" shows and the hero has no "N of M" count', () => {
    const page = html(COMPLETE, true);
    expect(shown(one(page, 'today-hero'))).toContain('Day complete!');
    expect(page).not.toContain('today-hero__count');
    expect(shown(one(page, 'today-hero'))).not.toMatch(/\b20 of 20\b/);
  });

  it('the confetti bursts inside .today-hero, only when celebrating', () => {
    const page = html(COMPLETE, true);
    expect(elements(page, 'confetti')).toHaveLength(1);
    expect(elements(one(page, 'today-hero'), 'confetti')).toHaveLength(1);
    expect(elements(html(COMPLETE), 'confetti')).toHaveLength(0);
  });

  it('.today-hero is the positioned box the confetti spreads from', () => {
    const position = decls(rules, (s) => s === '.today-hero')
      .filter(([p]) => p === 'position')
      .map(([, v]) => v);
    expect(position).toContain('relative');
  });

  it('the confetti no longer waits for a ring fill (--motion-slow)', () => {
    const confetti = decls(rules, (s) => s.includes('confetti'))
      .filter(([p]) => p === 'animation' || p === 'animation-delay')
      .map(([, v]) => v)
      .join(' ');
    expect(confetti).not.toMatch(/--motion-slow/);
  });
});

// plan.md:19 Step 2: "The nothing-due band keeps its sleepy Pip and note."
// M14 14.4b: its card, under the Today line now.
describe('nothing-due band (plan Step 2)', () => {
  it('still says "Nothing due today" in its card', () => {
    expect(shown(one(html(NOTHING_DUE), 'today-hero'))).toContain('Nothing due today');
  });
});
