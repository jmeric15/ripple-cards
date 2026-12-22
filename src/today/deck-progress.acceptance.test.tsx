import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { decls, parse, splitReducedMotion, values } from '../design/testReading';
import type { StoredCard } from '../storage/db';
import { elements, props, shown, stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 3 (the word ladder on Today). Replaces the M5 version of this file: the
// approved plan replaces "N learnt · N in progress · N to learn" (request.md:68–70, :72, :79).
// request.md:64–65 the levels by gap; request.md:69–70 "Today's deck bar ... becomes the five-level
// ladder (bar + counts), VoiceOver text '86 Meet, 38 Recognise, …'"; request.md:74–75 mockup:
// "Your words" with "160 words", one bar of five segments, five columns each a count over a name.
// Standing rules (request.md:7–8): Reduce Motion, transform/opacity-only motion.
const DAY = 86_400_000;
const OLD = Date.UTC(2026, 0, 1);
/** A card; `gapDays` sets its schedule (due − lastReview), absent = never answered (Meet). */
const card = (key: string, gapDays?: number, archived = false): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived, createdAt: 1 },
  ...(gapDays === undefined
    ? {}
    : {
        schedule: {
          ...{ due: OLD + gapDays * DAY, lastReview: OLD },
          ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
        },
      }),
});
type Answered = Record<string, 'right'>;
const ready = (
  cards: StoredCard[],
  { record = true, answered = {} }: { record?: boolean; answered?: Answered } = {},
): TodayState => ({
  status: 'ready',
  day: record
    ? { ...{ day: '2026-03-10', reviews: cards.map((c) => c.key), newCards: [] }, answered }
    : undefined,
  cards,
  streak: 0,
});
const html = (state: TodayState, overrides: Partial<Parameters<typeof TodayView>[0]> = {}) =>
  renderToString(<TodayView {...props(state)} {...overrides} />);
const progress = (markup: string) => elements(markup, 'deck-progress');
const section = (markup: string) => {
  const found = progress(markup);
  expect(found).toHaveLength(1);
  return found[0];
};

/** `markup` with every aria-hidden="true" element (and its contents) cut out. */
const withoutHidden = (markup: string): string => {
  const open = /<(\w+)\b[^>]*\saria-hidden="true"[^>]*>/.exec(markup);
  if (!open) return markup;
  const re = new RegExp(`<${open[1]}\\b[^>]*>|</${open[1]}>`, 'g');
  re.lastIndex = open.index + open[0].length;
  let depth = /\/>$/.test(open[0]) ? 0 : 1;
  let end = re.lastIndex;
  for (let t = re.exec(markup); t && depth > 0; t = re.exec(markup)) {
    depth += t[0].startsWith('</') ? -1 : 1;
    end = re.lastIndex;
  }
  return withoutHidden(markup.slice(0, open.index) + markup.slice(end));
};
/** The text of the aria-hidden="true" parts only. */
const hiddenText = (markup: string): string[] =>
  [...markup.matchAll(/<(\w+)\b[^>]*\saria-hidden="true"[^>]*>/g)].map((m) => {
    const re = new RegExp(`<${m[1]}\\b[^>]*>|</${m[1]}>`, 'g');
    re.lastIndex = m.index + m[0].length;
    let depth = 1;
    let end = re.lastIndex;
    for (let t = re.exec(markup); t && depth > 0; t = re.exec(markup)) {
      depth += t[0].startsWith('</') ? -1 : 1;
      end = re.lastIndex;
    }
    return shown(markup.slice(m.index, end));
  });

const scale = (fill: string) => /transform:\s*scaleX\(([^)]*)\)/.exec(fill)?.[1];
/** The scaleX of each `.deck-progress__fill`, sorted ascending (stacking order is the code's choice). */
const fills = (markup: string) =>
  elements(markup, 'deck-progress__fill')
    .map(scale)
    .sort((a, b) => Number(a) - Number(b));

// 8 active cards, worked by hand: Meet a b; Recognise c (gap 0) d (2.99); Build e (3) f (6.99);
// Recall g (7); Master h (21). One archived card per level must not count.
const EIGHT = [
  ...[card('a'), card('b'), card('c', 0), card('d', 2.99)],
  ...[card('e', 3), card('f', 6.99), card('g', 7), card('h', 21)],
  ...[card('x1', undefined, true), card('x2', 1, true), card('x3', 4, true)],
  ...[card('x4', 10, true), card('x5', 40, true)],
];
const EIGHT_PHRASE = '2 Meet, 2 Recognise, 2 Build, 1 Recall, 1 Master';

describe('Your words card on Today (plan.md Step 3)', () => {
  // request.md:74 title "Your words" with "160 words" (active total)
  it('titles the card "Your words" with "8 words", archived left out', () => {
    const text = shown(section(html(ready(EIGHT))));
    expect(text).toMatch(/^Your words\b/);
    expect(text).toMatch(/\b8 words\b/);
  });

  // plan.md Design: "N words" / "1 word"
  it('says "1 word" for a one-card deck', () => {
    const text = shown(section(html(ready([card('a', 20.99)]))));
    expect(text).toMatch(/\b1 word\b/);
    expect(text).not.toMatch(/\b1 words\b/);
  });

  // plan.md Design: <section class="card deck-progress" aria-labelledby> with an h2 title
  it('is a card section labelled by its "Your words" heading', () => {
    const found = section(html(ready(EIGHT)));
    const open = /^<section\b[^>]*>/.exec(found)?.[0] ?? '';
    expect(open).toMatch(/class="[^"]*\bcard\b[^"]*"/);
    const id = /aria-labelledby="([^"]+)"/.exec(open)?.[1];
    expect(id).toBeDefined();
    expect(found).toMatch(new RegExp(`<h2\\b[^>]*\\sid="${id}"[^>]*>\\s*Your words\\s*</h2>`));
  });

  // request.md:69–70 the VoiceOver text names every level, zeros included (plan.md Design)
  it('gives VoiceOver one phrase with every level count', () => {
    const heard = shown(withoutHidden(section(html(ready(EIGHT)))));
    expect(heard).toContain(EIGHT_PHRASE);
    for (const name of ['Meet', 'Recognise', 'Build', 'Recall', 'Master'])
      expect(heard.split(name)).toHaveLength(2); // the phrase only: the grid is hidden
  });

  it.each([
    [
      'an all-Meet deck',
      [card('a'), card('b'), card('c')],
      '3 Meet, 0 Recognise, 0 Build, 0 Recall, 0 Master',
    ],
    [
      'an all-Master deck',
      [card('a', 21), card('b', 60)],
      '0 Meet, 0 Recognise, 0 Build, 0 Recall, 2 Master',
    ],
    ['a one-card deck', [card('a', 20.99)], '0 Meet, 0 Recognise, 0 Build, 1 Recall, 0 Master'],
  ])('reads zeros in the phrase for %s', (_, cards, phrase) => {
    expect(shown(withoutHidden(section(html(ready(cards)))))).toContain(phrase);
  });

  // request.md:75 "five columns, each a count over a level name"; plan.md: the grid is aria-hidden
  it('shows five columns, a count over each level name, hidden from VoiceOver', () => {
    const hidden = hiddenText(section(html(ready(EIGHT)))).join(' ');
    expect(hidden).toMatch(/\b2 Meet 2 Recognise 2 Build 1 Recall 1 Master\b/);
  });

  // request.md:68–70, :79: the ladder replaces "learnt · in progress · to learn"
  it('drops the old learnt / in progress / to learn line', () => {
    const page = html(ready(EIGHT));
    expect(shown(page)).not.toMatch(/to learn|in progress|\d+ learnt/);
    expect(page).not.toContain('deck-progress__counts');
  });

  // plan.md A2 / Step 3: after the backup reminder, before the nav tiles
  it('sits after the backup reminder and before the nav tiles', () => {
    const page = html(ready(EIGHT), { backupDue: true });
    const at = page.search(/class="(?:[^"]*\s)?deck-progress(?:\s[^"]*)?"/);
    expect(at).toBeGreaterThan(page.indexOf('Back up now'));
    expect(at).toBeLessThan(page.indexOf('today-nav'));
  });

  // plan.md A2: shown whenever there are active cards
  it('shows on a nothing-due day and on a complete day', () => {
    const nothingDue = html(ready([card('a'), card('b', 30)], { record: false }));
    expect(shown(withoutHidden(section(nothingDue)))).toContain(
      '1 Meet, 0 Recognise, 0 Build, 0 Recall, 1 Master',
    );
    const complete = html(
      ready([card('a', 3), card('b', 3)], { answered: { a: 'right', b: 'right' } }),
    );
    expect(shown(complete)).toContain('Day complete!');
    expect(shown(withoutHidden(section(complete)))).toContain(
      '0 Meet, 0 Recognise, 2 Build, 0 Recall, 0 Master',
    );
  });

  // plan.md Step 3: nothing on an empty or all-archived deck
  it.each([
    ['an empty deck', ready([], { record: false })],
    ['an all-archived deck', ready([card('a', undefined, true), card('b', 30, true)])],
  ])('shows no ladder for %s', (_, state) => {
    const page = html(state);
    expect(page).not.toContain('deck-progress');
    expect(shown(page)).not.toMatch(/Your words|\d+ Meet|\d+ Master/);
  });
});

describe('Ladder bar (plan.md Step 3)', () => {
  // plan.md Design: five fills stacked from the left; Meet meet/total, Recognise (meet+rec)/total,
  // ... Master 1. By hand for 2/2/2/1/1 of 8: 0.25, 0.5, 0.75, 0.875, 1 (plan.md Step 3, R1 C6).
  it('scales the five fills to 0.25, 0.5, 0.75, 0.875 and 1 for a 2/2/2/1/1 deck', () => {
    expect(fills(html(ready(EIGHT)))).toEqual(['0.25', '0.5', '0.75', '0.875', '1']);
  });

  // plan.md Design colours: Meet = border, then level-recognise/build/recall/master, each fill one
  // colour; read from the fill's classes' CSS rules or its inline style.
  it('paints each fill in its level colour', () => {
    const rules = parse(splitReducedMotion(stylesheets()).outside);
    const paint = (fill: string) => {
      const classes = /class="([^"]*)"/.exec(fill)?.[1].split(/\s+/) ?? [];
      const inline = /style="([^"]*)"/.exec(fill)?.[1] ?? '';
      return [
        inline,
        ...classes.flatMap((c) => [
          ...values(rules, `.${c}`, 'background'),
          ...values(rules, `.${c}`, 'background-color'),
        ]),
      ].join(' ');
    };
    const byScale = new Map(
      elements(html(ready(EIGHT)), 'deck-progress__fill').map((f) => [scale(f), paint(f)]),
    );
    expect(byScale.get('0.25')).toContain('var(--color-border)');
    expect(byScale.get('0.5')).toContain('var(--color-level-recognise)');
    expect(byScale.get('0.75')).toContain('var(--color-level-build)');
    expect(byScale.get('0.875')).toContain('var(--color-level-recall)');
    expect(byScale.get('1')).toContain('var(--color-level-master)');
  });

  it('fills everything for an all-Meet deck and only Master for an all-Master deck', () => {
    expect(fills(html(ready([card('a'), card('b'), card('c')])))).toEqual([
      '1',
      '1',
      '1',
      '1',
      '1',
    ]);
    expect(fills(html(ready([card('a', 21), card('b', 60)])))).toEqual(['0', '0', '0', '0', '1']);
  });

  // plan.md Design: "Bar aria-hidden"; the hidden phrase carries the numbers
  it('hides the bar from VoiceOver and has no progressbar role', () => {
    const found = section(html(ready(EIGHT)));
    expect(elements(found, 'deck-progress__fill')).toHaveLength(5);
    expect(withoutHidden(found)).not.toContain('deck-progress__fill');
    expect(found).not.toContain('role="progressbar"');
  });
});

describe('Ladder styles (plan.md Step 3)', () => {
  const css = stylesheets();
  const rules = parse(splitReducedMotion(css).outside);
  const reduced = parse(splitReducedMotion(css).reduced);
  const FILL = '.deck-progress__fill';

  // request.md:8 transform-only motion; plan.md: transform-origin, transition carry over
  it('eases the fills by transform only, from the left edge', () => {
    expect(values(rules, FILL, 'transform-origin')).toContain('left');
    const transitions = decls(rules, (s) => s.startsWith('.deck-progress'))
      .filter(([p]) => p === 'transition' || p === 'transition-property')
      .map(([, v]) => v);
    expect(transitions.length).toBeGreaterThan(0);
    for (const t of transitions)
      expect(t).toMatch(/^transform\b(?![^,]*,\s*(?!transform|opacity))/);
  });

  // request.md:8 Reduce Motion respected
  it('turns the fill transition off under Reduce Motion', () => {
    expect(values(reduced, FILL, 'transition')).toContain('none');
  });

  // plan.md Step 3 "segment/legend/grid rules replacing the learnt/learning rules"
  it('drops the learnt / in progress rules', () => {
    expect(css).not.toMatch(/deck-progress__(?:fill|key)--(?:learnt|learning|new)\b/);
  });

  // plan.md Design "Legend at 390 px": names may wrap (overflow-wrap: anywhere), columns min-width 0
  it('lets level names wrap rather than clip', () => {
    const ladder = decls(rules, (s) => s.startsWith('.deck-progress'));
    expect(ladder).toContainEqual(['overflow-wrap', 'anywhere']);
    expect(ladder).toContainEqual(['min-width', '0']);
  });
});

describe('Ladder while Today reloads (plan.md Step 3)', () => {
  // plan.md A2: inside the inert .today-body while reloading
  it('renders inside the inert div.today-body', () => {
    const previous = ready(EIGHT) as Extract<TodayState, { status: 'ready' }>;
    const page = html(previous, { state: undefined, previous });
    const body = elements(page, 'today-body');
    expect(body).toHaveLength(1);
    expect(body[0]).toMatch(/^<div\b[^>]*\sinert(?:=""|="true")?(?=[\s>])/);
    expect(shown(withoutHidden(section(body[0])))).toContain(EIGHT_PHRASE);
  });
});
