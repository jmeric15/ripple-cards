import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decls, parse, values } from '../design/testReading';
import type { Level } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, elements, keys, props, shown, stylesheets } from './fixtures';
import { levelRounds } from './rounds';
import { buttons, classes } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 2 "Hero band + card + button" + Decisions (Band, Ring card, Primary
// button, Nothing due) as changed by plan review r1 (R1-1 Pip inside the ring via ProgressRing
// children, R1-4 no clipping, R1-5 clock + text-align start, R1-10 count once) and r2 (R2-1 the
// ≤359px stack, R2-2 Pip 56, R2-3 Pip aria-hidden); 6.6a docs (R1-9). request.md:68-70 (6.6),
// request.md:79 (mockup), request.md:83 (deliverable). M7 T1.5a-1 took the ring, Pip in it, the
// glow and the steps line off the card: the count is now plain text, read once.

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const doc = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12)); // a Tuesday
});
afterEach(() => {
  vi.useRealTimers();
});

type Ready = Extract<TodayState, { status: 'ready' }>;

/** `n` live cards, the first `withSteps` at best 2 (1 step each by hand: best − 1). */
const cardsWithSteps = (n: number, withSteps: number): StoredCard[] =>
  deck(n).map((card, i) => (i < withSteps ? { ...card, best: 2 as Level } : card));

/** A day queuing every card as a review, `answered` right, the day starting at `stepsAtStart`. */
const state = (
  cards: StoredCard[],
  answered: string[],
  { stepsAtStart, streak = 6 }: { stepsAtStart?: number; streak?: number } = {},
): Ready => {
  const day: DayRecord = {
    ...{ day: '2026-12-22', reviews: cards.map((c) => c.key), newCards: [] },
    answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
    ...(stepsAtStart === undefined ? {} : { stepsAtStart }),
  };
  return { status: 'ready', day, cards, streak };
};

/** The card keys of each of the day's rounds (30 reviews → Recognise 13, Sort 17; M14 14.3a-2). */
const roundKeys = (s: Ready) => levelRounds(s.day!, s.cards).map((r) => r.cards.map((c) => c.key));

const CARDS_30 = cardsWithSteps(30, 14);
const R = roundKeys(state(CARDS_30, []));
/** Recognise done and 1 of Sort: 14 of 30, 16 reviews left (16 × 8 s = 128 s → about 3 min). */
const MID = state(CARDS_30, [...R[0], ...R[1].slice(0, 1)], { stepsAtStart: 0 });
const FRESH = state(CARDS_30, [], { stepsAtStart: 14 });
const ONLY_SORT = state(CARDS_30, R[1].slice(0, 4), { stepsAtStart: 0 });
const RECOGNISE_DONE = state(CARDS_30, R[0], { stepsAtStart: 0 });
const COMPLETE = state(CARDS_30, keys(30), { stepsAtStart: 0 });
// Every card already scheduled-free and no queue: Nothing due today.
const NOTHING_DUE: Ready = {
  ...state(deck(5), []),
  day: { ...state([], []).day!, stepsAtStart: 0 },
};

const html = (s: TodayState, extra: { celebrate?: boolean } = {}) =>
  renderToString(<TodayView {...props(s)} {...extra} />);
const one = (page: string, cls: string) => {
  const found = elements(page, cls);
  expect(found, `.${cls}`).toHaveLength(1);
  return found[0];
};
const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;
const heroButton = (s: TodayState, onStart: (index: number) => void = () => {}) => {
  const found = buttons(TodayView({ ...props(s), onStart })).filter((b) =>
    classes(b).includes('today-start'),
  );
  expect(found).toHaveLength(1);
  return found[0];
};

describe('the band (plan Decisions "Band", R1-5)', () => {
  it('Today opens with it: date, visible Today, streak pill, before the round rows', () => {
    const page = html(MID);
    const band = one(page, 'today-band');
    expect(shown(band)).toMatch(/^Tuesday 22 December Today\b/);
    expect(shown(one(band, 'today-streak'))).toBe('🔥 6-day streak');
    expect(page.indexOf('today-band')).toBeLessThan(page.indexOf('round-list'));
  });

  it('the visible "Today" is aria-hidden; the hidden h1 stays first and the only Today heading', () => {
    const page = html(MID);
    expect(page).toMatch(/^<h1 class="visually-hidden"[^>]*>Today<\/h1>/);
    expect(one(page, 'today-band')).toMatch(
      /<(\w+)\b[^>]*aria-hidden="true"[^>]*>\s*Today\s*<\/\1>/,
    );
    // A visible heading marked aria-hidden is fine; only one Today heading reaches VoiceOver.
    const headings = /<h[1-6]\b(?![^>]*aria-hidden="true")[^>]*>\s*Today\s*<\/h[1-6]>/g;
    expect(page.match(headings)).toHaveLength(1);
  });

  // M7 T1.5b-1: an open day's band holds only the date, Today and the streak; the count and the
  // Start button are on the Today's job card after it.
  it("holds no card on an open day; Today's job follows it", () => {
    const page = html(MID);
    expect(one(page, 'today-band')).not.toContain('today-hero');
    expect(page.indexOf('today-job')).toBeGreaterThan(page.indexOf('today-band'));
  });

  it('no streak pill at 0 days', () => {
    expect(html(state(CARDS_30, [], { streak: 0 }))).not.toContain('today-streak');
  });
});

// M7 T1.5b-1: the count is on the Today's job card's head.
describe('the day\'s count (plan Decisions "Ring card", R1-10; M7 T1.5a-1, T1.5b-1)', () => {
  it('"14 of 30" is seen once, as the job card\'s count', () => {
    const page = html(MID);
    expect(count(shown(page), '14 of 30')).toBe(1);
    expect(shown(one(page, 'today-job__count'))).toMatch(/^14 of 30 cards\b/);
  });

  it('reads "14 of 30 cards · about 3 min left" (16 reviews × 8 s = 128 s)', () => {
    expect(shown(one(html(MID), 'today-job__count'))).toBe('14 of 30 cards · about 3 min left');
  });
});

describe('the primary button (plan Decisions "Primary button", R1-10)', () => {
  it.each([
    ['nothing answered', 'Start Recognise', 0, FRESH],
    ['Recognise done, Sort part-done', 'Continue Sort', 1, MID],
    ['Sort part-done, Recognise untouched', 'Continue Sort', 1, ONLY_SORT],
    ['Recognise done, the rest untouched', 'Start Sort', 1, RECOGNISE_DONE],
  ])('%s: "%s" opens round index %i', (_, label, index, s) => {
    const onStart = vi.fn();
    const button = heroButton(s, onStart);
    expect(classes(button)).toEqual(expect.arrayContaining(['btn', 'btn--block']));
    button.props.onClick?.();
    expect(onStart.mock.calls).toEqual([[index]]);
    expect(shown(one(html(s), 'today-start'))).toBe(label);
  });

  // M7 T1.5b-1: moved from the band to the foot of the Today's job card.
  it("is on the Today's job card, once", () => {
    expect(one(html(MID), 'today-job')).toContain('today-start');
    expect(one(html(MID), 'today-band')).not.toContain('today-start');
  });

  it('keeps a 44px touch target (no smaller height on .today-start)', () => {
    const rules = parse(stylesheets());
    for (const [p, v] of decls(rules, (s) => s.includes('.today-start'))) {
      if (/^(min-)?height$/.test(p)) expect(Number.parseFloat(v)).toBeGreaterThanOrEqual(44);
    }
  });
});

describe('Day complete on the hero (plan Decisions "Ring card", request.md:69)', () => {
  it('"Day complete!" in the card, no primary button', () => {
    const page = html(COMPLETE);
    const hero = one(one(page, 'today-band'), 'today-hero');
    expect(shown(one(hero, 'today-complete'))).toBe('Day complete!');
    expect(page).not.toContain('today-start');
  });

  it('with celebrate the confetti bursts in the card', () => {
    expect(one(html(COMPLETE, { celebrate: true }), 'today-hero')).toContain('confetti');
  });
});

describe('other Today states (plan Decisions "Nothing due", "Band")', () => {
  it('nothing due: the band with sleepy Pip and "Nothing due today", no button', () => {
    const page = html(NOTHING_DUE);
    const band = one(page, 'today-band');
    expect(shown(band)).toContain('Tuesday 22 December');
    expect(shown(band)).toContain('Nothing due today');
    expect(band).toContain('aria-label="Pip the brain, sleepy"');
    expect(one(band, 'today-streak')).toBeTruthy();
    expect(page).not.toContain('today-start');
  });

  it('empty deck: no band, the welcome message as before', () => {
    const page = html({ status: 'ready', day: undefined, cards: [], streak: 0 });
    expect(page).not.toContain('today-band');
    expect(shown(page)).toContain('Add some words to start');
  });

  it('every card archived: no band, the archived message as before', () => {
    const page = html(state(deck(3, { archived: true }), []));
    expect(page).not.toContain('today-band');
    expect(shown(page)).toContain('All your cards are archived.');
  });
});

describe('hero CSS (plan Decisions "Band", R1-4, R1-5, R2-1)', () => {
  const css = stylesheets();
  const rules = parse(css);
  const fill = (selector: string) =>
    decls(rules, (s) => s === selector)
      .filter(([p]) => p === 'background' || p === 'background-color')
      .map(([, v]) => v);

  // M7 T1.2: the band has no fill (teal is for progress); its text is ink on the page.
  it('the band has no fill and sets ink text', () => {
    expect(fill('.today-band')).toEqual([]);
    expect(values(rules, '.today-band', 'color')).toContain('var(--color-text)');
  });

  it("the card sets ink text (not the band's white) and the steps pill is text on gold-soft", () => {
    const heroColours = decls(rules, (s) => s.startsWith('.today-hero')).filter(
      ([p]) => p === 'color',
    );
    expect(heroColours.map(([, v]) => v)).toContain('var(--color-text)');
    expect(fill('.today-steps')).toContain('var(--color-gold-soft)');
    for (const colour of values(rules, '.today-steps', 'color')) {
      expect(colour).toBe('var(--color-text)');
    }
  });

  it('nothing clips the band or the card (overflow visible only)', () => {
    for (const selector of ['.today-band', '.today-hero']) {
      for (const [p, v] of decls(rules, (s) => s === selector)) {
        if (/^overflow(-x|-y)?$/.test(p))
          expect(`${selector} ${p}: ${v}`).toBe(`${selector} ${p}: visible`);
      }
    }
  });

  it('band and card align text to the start (main centres text)', () => {
    expect(values(rules, '.today-band', 'text-align')).toContain('start');
    expect(values(rules, '.today-hero', 'text-align')).toContain('start');
  });
});

describe('docs (6.6a: README Today section + checklist band lines, R1-9, R2-1)', () => {
  it('the README Today section describes the band and the Start/Continue Round button', () => {
    const readme = doc('../../README.md');
    const today = readme.slice(
      readme.indexOf('## Today'),
      readme.indexOf('\n## ', readme.indexOf('## Today') + 1),
    );
    // Round done's "teal band" is already described there, so the band must come with the date.
    expect(today).toMatch(/\bband\b[^.]*\bdate\b|\bdate\b[^.]*\bband\b/i);
    expect(today).toMatch(/Continue Recognise/); // M14 14.3a-2: the button names the level
  });

  it('the iPhone checklist covers the band: light/dark, 320pt, a 3-digit count, VoiceOver once', () => {
    // Each check with its wrapped continuation lines joined, so a wrapped item reads as one.
    const items = doc('../../docs/iphone-checklist.md')
      .split(/\n(?=\s*- \[ \]|\S)/)
      .filter((item) => /^\s*- \[ \]/.test(item))
      .map((item) => item.replace(/\s+/g, ' '));
    const checks = (re: RegExp) => items.filter((item) => re.test(item));
    // Today's band, not Round done's (already checked in light and dark): the light/dark check
    // names the date, the streak or Today.
    const band = (l: string) => /\bband\b/i.test(l) && /\bdate\b|streak|\bToday\b/.test(l);
    expect(checks(/\bdark\b/).filter(band)).not.toEqual([]);
    expect(checks(/\bband\b[^]*320|320[^]*\bband\b/i)).not.toEqual([]);
    expect(checks(/120 of 150/)).not.toEqual([]);
    expect(checks(/VoiceOver[^\n]*\bonce\b/)).not.toEqual([]);
  });
});
