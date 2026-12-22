import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProgressRing } from '../design/ProgressRing';
import { decls, parse, values } from '../design/testReading';
import type { Level } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, elements, keys, props, shown, stylesheets } from './fixtures';
import { todayRounds } from './rounds';
import { buttons, classes } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 2 "Hero band + card + button" + Decisions (Band, Ring card, Primary
// button, Nothing due) as changed by plan review r1 (R1-1 Pip inside the ring via ProgressRing
// children, R1-4 no clipping, R1-5 clock + text-align start, R1-10 count once) and r2 (R2-1 the
// ≤359px stack, R2-2 Pip 56, R2-3 Pip aria-hidden); 6.6a docs (R1-9). request.md:68-70 (6.6),
// request.md:79 (mockup), request.md:83 (deliverable).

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

/** The card keys of each of the day's rounds (30 cards → three rounds of 10). */
const roundKeys = (s: Ready) => todayRounds(s.day!, s.cards).map((r) => r.cards.map((c) => c.key));

const CARDS_30 = cardsWithSteps(30, 14);
const R = roundKeys(state(CARDS_30, []));
/** Round 1 done and 4 of Round 2: 14 of 30, 16 reviews left (16 × 8 s = 128 s → about 3 min). */
const MID = state(CARDS_30, [...R[0], ...R[1].slice(0, 4)], { stepsAtStart: 0 });
const FRESH = state(CARDS_30, [], { stepsAtStart: 14 });
const ONLY_ROUND_2 = state(CARDS_30, R[1].slice(0, 4), { stepsAtStart: 0 });
const ROUND_1_DONE = state(CARDS_30, R[0], { stepsAtStart: 0 });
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

  it('the visible "Today" is aria-hidden; the hidden h2 stays first and the only Today heading', () => {
    const page = html(MID);
    expect(page).toMatch(/^<h2 class="visually-hidden"[^>]*>Today<\/h2>/);
    expect(one(page, 'today-band')).toMatch(
      /<(\w+)\b[^>]*aria-hidden="true"[^>]*>\s*Today\s*<\/\1>/,
    );
    // A visible heading marked aria-hidden is fine; only one Today heading reaches VoiceOver.
    const headings = /<h[1-6]\b(?![^>]*aria-hidden="true")[^>]*>\s*Today\s*<\/h[1-6]>/g;
    expect(page.match(headings)).toHaveLength(1);
  });

  it('holds the ring card', () => {
    expect(one(html(MID), 'today-band')).toContain('today-hero');
  });

  it('no streak pill at 0 days', () => {
    expect(html(state(CARDS_30, [], { streak: 0 }))).not.toContain('today-streak');
  });
});

describe('the ring card (plan Decisions "Ring card", R1-1, R1-10, R2-2, R2-3)', () => {
  it('"14 of 30" is seen once and is the progressbar\'s name', () => {
    const page = html(MID);
    expect(count(shown(page), '14 of 30')).toBe(1);
    expect(shown(one(page, 'today-hero__count'))).toBe('14 of 30');
    expect(one(page, 'progress-ring')).toMatch(
      /role="progressbar"[^>]*aria-label="14 of 30"|aria-label="14 of 30"[^>]*role="progressbar"/,
    );
  });

  it('the visible count is aria-hidden, so VoiceOver reads it once', () => {
    expect(one(html(MID), 'today-hero__count')).toMatch(/^<[^>]*aria-hidden="true"/);
  });

  it('reads "cards today · about 3 min left" (16 reviews × 8 s = 128 s)', () => {
    expect(shown(one(html(MID), 'today-hero'))).toContain('cards today · about 3 min left');
  });

  it('a 112px ring with a 56px Pip inside it, wrapped aria-hidden', () => {
    const ring = one(html(MID), 'progress-ring');
    expect(ring).toMatch(/width:\s*112px/);
    const pip = ring.search(/<svg\b[^>]*aria-label="Pip the brain, happy"/);
    expect(pip).toBeGreaterThan(-1);
    expect(ring.slice(pip)).toMatch(/^<svg\b[^>]*\bwidth="56"/);
    expect(hiddenAncestor(ring, pip)).toBe(true);
  });

  it('"+14 steps today" pill in the card', () => {
    expect(shown(one(one(html(MID), 'today-hero'), 'today-steps'))).toBe('+14 steps today');
  });

  it('no steps pill with no steps gained today, nor without a starting count', () => {
    expect(html(FRESH)).not.toContain('today-steps');
    expect(html(state(CARDS_30, R[0]))).not.toContain('today-steps');
  });

  // 20 cards at best 2 = 20 steps from 0: Drop (20) reached today.
  it('"You reached Drop today" sits inside the card', () => {
    const page = html(state(cardsWithSteps(20, 20), keys(3), { stepsAtStart: 0 }));
    expect(shown(one(one(page, 'today-hero'), 'today-stop'))).toBe('You reached Drop today');
    expect(shown(one(page, 'today-steps'))).toBe('+20 steps today');
  });
});

describe('the primary button (plan Decisions "Primary button", R1-10)', () => {
  it.each([
    ['nothing answered', 'Start Round 1', 0, FRESH],
    ['Round 1 done, Round 2 part-done', 'Continue Round 2', 1, MID],
    ['Round 2 part-done, Round 1 untouched', 'Continue Round 2', 1, ONLY_ROUND_2],
    ['Round 1 done, the rest untouched', 'Start Round 2', 1, ROUND_1_DONE],
  ])('%s: "%s" opens round index %i', (_, label, index, s) => {
    const onStart = vi.fn();
    const button = heroButton(s, onStart);
    expect(classes(button)).toEqual(expect.arrayContaining(['btn', 'btn--block']));
    button.props.onClick?.();
    expect(onStart.mock.calls).toEqual([[index]]);
    expect(shown(one(html(s), 'today-start'))).toBe(label);
  });

  it('is in the band, once', () => {
    expect(one(html(MID), 'today-band')).toContain('today-start');
  });

  it('keeps a 44px touch target (no smaller height on .today-start)', () => {
    const rules = parse(stylesheets());
    for (const [p, v] of decls(rules, (s) => s.includes('.today-start'))) {
      if (/^(min-)?height$/.test(p)) expect(Number.parseFloat(v)).toBeGreaterThanOrEqual(44);
    }
  });
});

describe('Day complete on the hero (plan Decisions "Ring card", request.md:69)', () => {
  it('"Day complete!" in the card, Pip cheering in the ring, no primary button', () => {
    const page = html(COMPLETE);
    const hero = one(one(page, 'today-band'), 'today-hero');
    expect(shown(one(hero, 'today-complete'))).toBe('Day complete!');
    expect(one(hero, 'progress-ring')).toContain('aria-label="Pip the brain, cheering"');
    expect(page).not.toContain('today-start');
  });

  it('keeps the glow, and with celebrate the glow fades in and confetti bursts', () => {
    expect(one(html(COMPLETE), 'today-hero')).toContain('today-hero__glow');
    const celebrating = one(html(COMPLETE, { celebrate: true }), 'today-hero');
    expect(celebrating).toContain('today-hero__glow--in');
    expect(celebrating).toContain('confetti');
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

describe('ProgressRing children (plan R1-1)', () => {
  it('shows children in the middle in place of the label; the label stays its name', () => {
    const page = renderToString(
      <ProgressRing value={0.5} label="14 of 30">
        <span class="inside">Pip</span>
      </ProgressRing>,
    );
    expect(page).toContain('aria-label="14 of 30"');
    expect(page).toContain('<span class="inside">Pip</span>');
    expect(shown(page)).not.toContain('14 of 30');
  });

  it('without children it still shows the label', () => {
    expect(shown(renderToString(<ProgressRing value={0.5} label="14 of 30" />))).toBe('14 of 30');
  });
});

describe('hero CSS (plan Decisions "Band", R1-4, R1-5, R2-1)', () => {
  const css = stylesheets();
  const rules = parse(css);
  const fill = (selector: string) =>
    decls(rules, (s) => s === selector)
      .filter(([p]) => p === 'background' || p === 'background-color')
      .map(([, v]) => v);

  it('the band is teal edge with on-secondary text (the tested 6.1:1 pair)', () => {
    expect(fill('.today-band')).toContain('var(--color-secondary-edge)');
    expect(values(rules, '.today-band', 'color')).toContain('var(--color-on-secondary)');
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

  it('under 360px the card stacks', () => {
    const open = /@media\s*\(\s*max-width:\s*359px\s*\)\s*\{/.exec(css);
    expect(open).not.toBeNull();
    const block = css.slice(open!.index, blockEnd(css, open!.index + open![0].length));
    expect(decls(parse(block), (s) => s.startsWith('.today-hero'))).toContainEqual([
      'flex-direction',
      'column',
    ]);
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
    expect(today).toMatch(/Continue Round/);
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

/** Whether some element strictly between the ring's root and index `at` is aria-hidden="true". */
function hiddenAncestor(markup: string, at: number): boolean {
  const open: string[] = [];
  for (const tag of markup.slice(0, at).matchAll(/<\/?(\w+)\b[^>]*?(\/?)>/g)) {
    if (tag[0].startsWith('</')) open.pop();
    else if (!tag[2]) open.push(tag[0]);
  }
  return open.slice(1).some((t) => /aria-hidden="true"/.test(t));
}

/** The index just past the `}` closing the block whose `{` ends at `start`. */
function blockEnd(css: string, start: number): number {
  let depth = 1;
  let i = start;
  for (; depth > 0 && i < css.length; i++) depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
  return i;
}
