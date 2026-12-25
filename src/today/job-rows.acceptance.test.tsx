import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { contrast } from '../design/contrast';
import { decls, parse, splitReducedMotion, values } from '../design/testReading';
import { palette } from '../design/tokens';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, elements, keys, props, ready, shown, stylesheets } from './fixtures';
import { levelRounds } from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 2 "Today's job card and rows" (the rows; the card shipped in T1.5b-1a). request.md:116 "rounds as a job list
// showing '9 of 11 right' when done"; request.md:142-143 the mock's round list (tick / number,
// name, games, "9 of 11 right"), Start; request.md:155-158 the design: h2 "Today's job" with
// "11 of 21 cards" on the right, rows of a 32px mark (done: green disc with ✓; next: 3px coral
// ring with the number), name over games, "9 of 11 right" (done) or "10 cards" on the right, then
// the Start button inside the card; request.md:149 Keep going below Today's job; request.md:146-147
// empty states keep today's content; request.md:134 Reduce Motion; request.md:25 coral = the next
// action, all text WCAG AA; request.md:53/102 Q6 320 pt and large text (recommendation: nothing
// truncates). Names (classes, labels) are plan.md's.

const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const DAY = '2026-03-10';

/** A ready day over `cards` built directly, so answers can hold any outcome. */
const dayOf = (
  cards: StoredCard[],
  answered: Record<string, Outcome>,
  extra: Partial<DayRecord> = {},
): TodayState => ({
  status: 'ready',
  day: { day: DAY, reviews: cards.map((c) => c.key), newCards: [], answered, ...extra },
  cards,
  streak: 0,
});
const all = (ks: string[], outcome: Outcome) => Object.fromEntries(ks.map((k) => [k, outcome]));

/** Markup with every aria-hidden="true" element (and its contents) cut out: what VoiceOver reads. */
const stripHidden = (markup: string): string => {
  const open = /<(\w+)\b[^>]*\baria-hidden="true"[^>]*>/;
  let out = markup;
  for (let m = open.exec(out); m; m = open.exec(out)) {
    const re = new RegExp(`<${m[1]}\\b[^>]*>|</${m[1]}>`, 'g');
    re.lastIndex = m.index + m[0].length;
    let depth = 1;
    let end = re.lastIndex;
    for (let t = re.exec(out); t && depth > 0; t = re.exec(out)) {
      depth += t[0].startsWith('</') ? -1 : 1;
      end = re.lastIndex;
    }
    out = out.slice(0, m.index) + out.slice(end);
  }
  return out;
};
const decode = (s: string) =>
  s
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"');
/** shown() puts a space where each tag was; a space before a comma is that artefact, not speech. */
const voice = (row: string) => decode(shown(stripHidden(row))).replace(/\s+,/g, ',');
const text = (markup: string) => decode(shown(markup));

const rowsOf = (markup: string) => elements(markup, 'round-row').filter((r) => r.startsWith('<li'));
const statusOf = (row: string) => {
  const found = elements(row, 'round-row__status');
  expect(found, `one .round-row__status in ${row}`).toHaveLength(1);
  return text(found[0]);
};
/** The status as seen: its visually-hidden lead-in (", " / "done, ") left out. */
const seenStatus = (row: string) =>
  text(stripVisuallyHidden(elements(row, 'round-row__status')[0] ?? ''));
const stripVisuallyHidden = (markup: string) =>
  markup.replace(/<span\b[^>]*class="visually-hidden"[^>]*>[^<]*<\/span>/g, '');
// --- Fixtures -------------------------------------------------------------------------------
// One round of 11 multiple-choice reviews (rounds are about 10 or more, so 11 stay one round);
// a review is guessed at 8 s, so 11 left are "about 2 min".
const ELEVEN = deck(11);
const FRESH_11 = ready(ELEVEN);
// One round of 8; 5 answered → "3 of 8 left", 3 × 8 s → "about 1 min".
const PART_8 = ready(deck(8), keys(5));

// Three rounds over 32 cards (M14 14.3a-2: by level): New words 8, Recognise 16 and Master 8.
const THREE = deck(32);
const slice = (from: number, n = 8) => THREE.slice(from, from + n).map((c) => c.key);
const GROUPS = { typing: slice(16), newCards: slice(24) };
const threeDay = (answered: Record<string, Outcome>): TodayState => {
  const state = ready(THREE, [], GROUPS) as Extract<TodayState, { status: 'ready' }>;
  return { ...state, day: { ...state.day!, answered } };
};
const roundKeys = (i: number) =>
  levelRounds((threeDay({}) as { day: DayRecord }).day, THREE)[i].cards.map((c) => c.key);
const R1 = roundKeys(0);
const R2 = roundKeys(1);
// New words done with 2 wrong; 3 of Recognise answered.
const OPEN_THREE = threeDay({
  ...all(R1, 'right'),
  ...all(R1.slice(0, 2), 'wrong'),
  ...all(R2.slice(0, 3), 'right'),
});

// Complete days, one round of 11, each answered.
const MIXED = dayOf(ELEVEN, { ...all(keys(11), 'right'), k0: 'wrong', k1: 'wrong' });
const ZERO = dayOf(ELEVEN, all(keys(11), 'wrong'));
const SLOW_TYPO = dayOf(
  ELEVEN,
  Object.fromEntries(keys(11).map((k, i) => [k, i % 2 ? 'typo' : 'slow'] as const)),
);
// k0 (answered wrong) archived after answering: 10 live cards, 1 of them wrong.
const ARCHIVED_AFTER = dayOf(
  ELEVEN.map((c) => (c.key === 'k0' ? { ...c, archived: true } : c)),
  { ...all(keys(11), 'right'), k0: 'wrong', k1: 'wrong' },
);
// Keep going: the queue (k0, k1) done, one extra round of 4 new words (a matching board).
const extraDay = (answered: Record<string, Outcome>): Extract<TodayState, { status: 'ready' }> => ({
  status: 'ready',
  day: {
    ...{ day: DAY, reviews: ['k0', 'k1'], newCards: [], extraRounds: [['k2', 'k3', 'k4', 'k5']] },
    answered: { k0: 'right', k1: 'right', ...answered },
  },
  cards: deck(6),
  streak: 1,
});
const EXTRA_OPEN = extraDay({});
// The day's queue reopened (a row reopens when New cards per day goes up) beside an open extra.
const EXTRA_AND_DAY_OPEN: TodayState = { ...EXTRA_OPEN, day: { ...EXTRA_OPEN.day!, answered: {} } };
const EXTRA_DONE = extraDay({ k2: 'recognised', k3: 'wrong', k4: 'recognised', k5: 'recognised' });

// --- Rows -----------------------------------------------------------------------------------
describe('rows: mark, text, status (plan Step 2)', () => {
  it.each([
    ['today rows', OPEN_THREE],
    ['an extra row, open', EXTRA_OPEN],
    ['an extra row, done', EXTRA_DONE],
  ])('%s: DOM order is the node, then the text, then the status', (_, state) => {
    for (const row of rowsOf(html(state))) {
      const at = ['round-row__node', 'round-row__text', 'round-row__status'].map((c) =>
        row.indexOf(c),
      );
      expect(
        at.every((i) => i > -1),
        row,
      ).toBe(true);
      expect(at, row).toEqual([...at].sort((a, b) => a - b));
    }
  });

  it.each([
    ['2 of 11 wrong', MIXED, '9 of 11 right'],
    ['every answer wrong', ZERO, '0 of 11 right'],
    ['every answer slow or typo', SLOW_TYPO, '11 of 11 right'],
    ['a wrong card archived after answering', ARCHIVED_AFTER, '9 of 10 right'],
  ])('a done row, %s: its N of M right status', (_, state, expected) => {
    const [row] = rowsOf(html(state));
    expect(seenStatus(row)).toBe(expected);
  });

  // M14 14.3a-3: open rows add their minutes, rounded up (13 × 8 s = 104 s; 8 × 15 s = 120 s)
  it('three rounds: "6 of 8 right", "13 of 16 left · 2 min", "8 · 2 min"', () => {
    expect(rowsOf(html(OPEN_THREE)).map(seenStatus)).toEqual([
      '6 of 8 right',
      '13 of 16 left · 2 min',
      '8 · 2 min',
    ]);
  });

  it.each([
    // M14 14.3a-3: 11 × 8 s = 88 s → 2 min; 3 × 8 s → 1 min; 20 × 15 s = 300 s → 5 min
    ['fresh round of 11', FRESH_11, '11 · 2 min'],
    ['5 of 8 answered', PART_8, '3 of 8 left · 1 min'],
    ['a Master round of 20', ready(deck(20), [], { typing: keys(20) }), '20 · 5 min'],
  ])('an open row, %s: what roundLeft gave', (_, state, expected) => {
    expect(seenStatus(rowsOf(html(state))[0])).toBe(expected);
  });

  // M14 14.3a-3: a wrapped status keeps "left ·" together and "2 min" together (Gate 1, Unsettled 2)
  it('an open row joins its minutes with non-breaking spaces', () => {
    const [status] = elements(rowsOf(html(FRESH_11))[0], 'round-row__status');
    expect(status).toContain('\u00a0· 2\u00a0min');
  });

  // The readers above fold every tag into a space, so they can't see the hidden word's own space.
  it('a one-card row hides " card", with its space, for VoiceOver', () => {
    const [status] = elements(rowsOf(html(ready(deck(1))))[0], 'round-row__status');
    expect(status).toContain('1<span class="visually-hidden"> card</span>');
  });

  it('a done Keep going row: "3 of 4 right" (recognised ×3, wrong ×1)', () => {
    const rows = rowsOf(html(EXTRA_DONE));
    expect(seenStatus(rows.at(-1)!)).toBe('3 of 4 right');
  });

  it('a done row\'s status starts with a hidden "done, "', () => {
    const [row] = rowsOf(html(MIXED));
    expect(statusOf(row).replace(/\s+,/g, ',')).toBe('done, 9 of 11 right');
  });
});

describe('VoiceOver reads each row as one phrase (plan Step 2)', () => {
  it('today rows: level, games then status, a done row says "done, 6 of 8 right"', () => {
    expect(rowsOf(html(OPEN_THREE)).map(voice)).toEqual([
      'New words — Matching, done, 6 of 8 right',
      'Recognise — Choice · Swipe, 13 of 16 left · 2 min',
      'Master — Typing, 8 cards · 2 min',
    ]);
  });

  // M13 13.7c-2: about half the Recognise words swipe (seeded), so the row names Swipe too.
  it('a fresh single round: "Recognise — Choice · Swipe, 11 cards · 2 min"', () => {
    expect(voice(rowsOf(html(FRESH_11))[0])).toBe('Recognise — Choice · Swipe, 11 cards · 2 min');
  });

  it.each([
    ['open', EXTRA_OPEN, 'More new words — Matching, 4 left'],
    ['done', EXTRA_DONE, 'More new words — Matching, done, 3 of 4 right'],
  ])('an extra row, %s: its full phrase', (_, state, expected) => {
    expect(voice(rowsOf(html(state)).at(-1)!)).toBe(expected);
  });

  it.each([
    ['open three', OPEN_THREE],
    ['complete', MIXED],
    ['extras done', EXTRA_DONE],
  ])('%s: no stray ", " (no ", ," and nothing straight after the dash)', (_, state) => {
    for (const phrase of rowsOf(html(state)).map(voice)) {
      expect(phrase).not.toMatch(/,\s*,/);
      expect(phrase).not.toMatch(/—\s*,/);
    }
  });
});

describe('node labels name the level (plan Step 2; M14 14.3a-2)', () => {
  const labels = (markup: string) =>
    [...markup.matchAll(/<button\b[^>]*class="round-row__node[^"]*"[^>]*>/g)].map(
      (m) => /aria-label="([^"]*)"/.exec(m[0])?.[1],
    );

  it('"Continue Recognise", "Start Master" (New words done: no button)', () => {
    expect(labels(html(OPEN_THREE))).toEqual(['Continue Recognise', 'Start Master']);
  });

  it('"Start Recognise" fresh, "Continue Recognise" part-done', () => {
    expect(labels(html(FRESH_11))).toEqual(['Start Recognise']);
    expect(labels(html(PART_8))).toEqual(['Continue Recognise']);
  });

  it('an open extra round: "Start extra round 1"', () => {
    expect(labels(html(EXTRA_OPEN))).toEqual(['Start extra round 1']);
  });

  // From round-nodes (M14 14.3a-2): with the day done, the open extra is the round to do now
  it("a done day's open extra: its node is now, with its game's class", () => {
    const node = /<button\b[^>]*class="([^"]*)"/.exec(rowsOf(html(EXTRA_OPEN)).at(-1)!)?.[1];
    expect(node?.split(' ')).toEqual(
      expect.arrayContaining(['round-row__node--now', 'round-row__node--matching']),
    );
  });

  // M14 14.3b-2: one coral ring; an open round of the day wins over an open extra (round 0 here,
  // so a falsy-index slip shows too).
  it('an open day round beside an open extra: only the day round is now', () => {
    const rows = rowsOf(html(EXTRA_AND_DAY_OPEN));
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.map((row) => row.includes('round-row__node--now'))).toEqual(
      rows.map((_, i) => i === 0),
    );
  });

  it("a done row's mark is an aria-hidden ✓ span, before the text", () => {
    const [row] = rowsOf(html(MIXED));
    const node =
      /<span\b[^>]*class="round-row__node round-row__node--done"[^>]*>([^<]*)<\/span>/.exec(row);
    expect(node, row).not.toBeNull();
    expect(node![0]).toContain('aria-hidden="true"');
    expect(node![1].trim()).toBe('✓');
    expect(row.indexOf(node![0])).toBeLessThan(row.indexOf('round-row__text'));
  });
});

// --- CSS ------------------------------------------------------------------------------------
const px = (v: string | undefined) => (v === undefined ? NaN : Number.parseFloat(v));
describe('row CSS (plan Step 2)', () => {
  const css = stylesheets();
  const rules = parse(css);
  const last = (sel: string, ...propsInOrder: string[]) =>
    propsInOrder.map((p) => values(rules, sel, p).at(-1)).find((v) => v !== undefined);

  it('.round-row__node keeps a hit area of at least 44 × 44 px', () => {
    expect(px(last('.round-row__node', 'width', 'min-width'))).toBeGreaterThanOrEqual(44);
    expect(px(last('.round-row__node', 'height', 'min-height'))).toBeGreaterThanOrEqual(44);
  });

  it('.round-row__disc is a 32 px disc', () => {
    expect(values(rules, '.round-row__disc', 'width').at(-1)).toBe('32px');
    expect(values(rules, '.round-row__disc', 'height').at(-1)).toBe('32px');
  });

  it('.round-row is at least 44 px tall (min-height 44px)', () => {
    expect(values(rules, '.round-row', 'min-height').at(-1)).toBe('44px');
  });

  it('the round to do now has a 3 px coral (primary) ring', () => {
    const ring = decls(
      rules,
      (s) => s.includes('round-row__node--now') && !/--(choice|typing|matching|flip)/.test(s),
    ).filter(([p, v]) => p.startsWith('border') && v.includes('var(--color-primary)'));
    expect(ring.map(([, v]) => v).join(' ')).toMatch(/\b3px\b/);
  });

  it('.round-row__status: muted, at most half the row, and allowed to wrap', () => {
    const maxWidth = values(rules, '.round-row__status', 'max-width').at(-1);
    expect(maxWidth, 'max-width set').toMatch(/^\d+(\.\d+)?%$/);
    expect(px(maxWidth)).toBeLessThanOrEqual(50);
    expect(values(rules, '.round-row__status', 'color').at(-1)).toBe('var(--color-text-muted)');
    const nowrap = decls(rules, (s) => s.includes('.round-row__status')).filter(
      ([p, v]) => p === 'white-space' && v.includes('nowrap'),
    );
    expect(nowrap).toEqual([]);
  });

  it('Reduce Motion still cancels the node press', () => {
    const reduced = parse(splitReducedMotion(css).reduced);
    const cancel = decls(reduced, (s) => s === '.round-row__node:active').filter(
      ([p]) => p === 'transform',
    );
    expect(cancel.map(([, v]) => v)).toContain('none');
  });

  // From round-nodes and round-rows, deleted with their three-round fixtures (M14 14.3a-2).
  it('a done node is success with onSuccess, at least 3:1 in both themes', () => {
    expect(values(rules, '.round-row__node--done', 'background').join()).toContain(
      'var(--color-success)',
    );
    expect(values(rules, '.round-row__node--done', 'color')).toContain('var(--color-on-success)');
    for (const p of [palette.light, palette.dark]) {
      expect(contrast(p.onSuccess, p.success)).toBeGreaterThanOrEqual(3);
    }
  });

  it('the node joins the :focus-visible list', () => {
    const focus = rules.find((r) => r.selectors.includes('.btn:focus-visible'));
    expect(focus?.selectors).toContain('.round-row__node:focus-visible');
  });
});

// Rules that tie on specificity are decided by order, so read the files as main.tsx loads them.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
it('Reduce Motion cancels the node press after the press is set, in load order', () => {
  const css = read('../design/base.css') + read('../app.css');
  // The last press set, so one re-added in app.css (after base.css's Reduce Motion block) fails.
  const press = css.lastIndexOf(
    css.match(/\.round-row__node:active\s*\{\s*transform:\s*translateY/g)?.at(-1) ?? '\0',
  );
  const cancel = css.search(/\.round-row__node:active\s*\{[^}]*transform:\s*none/);
  expect(press).toBeGreaterThan(-1);
  expect(cancel).toBeGreaterThan(press);
});

// The coral ring and the outlined ring are graphics: WCAG 1.4.11 asks 3:1 on the card surface.
describe('ring contrast on the card surface, both themes (plan Step 2)', () => {
  it.each(
    (['light', 'dark'] as const).flatMap((theme) =>
      (['primary', 'border'] as const).map((ring) => [theme, ring] as const),
    ),
  )('%s: %s on surface ≥ 3:1', (theme, ring) => {
    const p = palette[theme];
    expect(contrast(p[ring], p.surface)).toBeGreaterThanOrEqual(3);
  });
});
