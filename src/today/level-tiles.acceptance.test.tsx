import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { decls, parse, splitReducedMotion, values } from '../design/testReading';
import type { StoredCard } from '../storage/db';
import { deck, elements, props, shown, stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md T1.5b-2 Step 1 "Tiles". request.md:116 and :145 (Q-D) "Your words as five
// level tiles"; request.md:160-162 the design: "a 5-column grid, each a 46px square with radius
// 14px in the level's colour holding the count (white ...) over the level name (12px, muted): Meet,
// Recognise, Build, Recall, Master"; request.md:148 (Q-F) levels keep their colours;
// request.md:150-151 the Your journey button stays last; request.md:134 Reduce Motion /
// transform-opacity motion; request.md:25 all text WCAG AA; request.md:53 + :104-105 (Q6, 320 pt and
// larger text, recommendation accepted). Classes, tokens and sizes from plan.md "What the user will
// see" and "Tests".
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
/** A nothing-due day over `cards` (no day record, so no rounds are built). */
const ready = (cards: StoredCard[]): TodayState => ({
  status: 'ready',
  day: undefined,
  cards,
  streak: 0,
});
const section = (cards: StoredCard[]) => {
  const found = elements(renderToString(<TodayView {...props(ready(cards))} />), 'deck-progress');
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

const LEVELS = ['meet', 'recognise', 'build', 'recall', 'master'] as const;
const NAMES = ['Meet', 'Recognise', 'Build', 'Recall', 'Master'];

/** Each tile as { modifier classes of its count, count text, name text, count before name }. */
const tiles = (markup: string) =>
  elements(markup, 'level-tile').map((tile) => {
    const [count] = elements(tile, 'level-tile__count');
    const [name] = elements(tile, 'level-tile__name');
    const classes = /class="([^"]*)"/.exec(count ?? '')?.[1].split(/\s+/) ?? [];
    return {
      levels: classes.filter((c) => c.startsWith('level-tile__count--')),
      count: shown(count ?? ''),
      name: shown(name ?? ''),
      countFirst:
        count !== undefined && name !== undefined && tile.indexOf(count) < tile.indexOf(name),
      countTag: /^<(\w+)/.exec(count ?? '')?.[1],
      nameTag: /^<(\w+)/.exec(name ?? '')?.[1],
      tag: /^<(\w+)/.exec(tile)?.[1],
    };
  });

// 8 active cards, worked by hand: Meet a b; Recognise c (gap 0) d (2.99); Build e (3) f (6.99);
// Recall g (7); Master h (21). One archived card per level must not count.
const EIGHT = [
  ...[card('a'), card('b'), card('c', 0), card('d', 2.99)],
  ...[card('e', 3), card('f', 6.99), card('g', 7), card('h', 21)],
  ...[card('x1', undefined, true), card('x2', 1, true), card('x3', 4, true)],
  ...[card('x4', 10, true), card('x5', 40, true)],
];
const EIGHT_PHRASE = '2 Meet, 2 Recognise, 2 Build, 1 Recall, 1 Master';

describe('Your words tiles (plan Step 1)', () => {
  // request.md:160-162 five columns in level order; plan: div.deck-progress__tiles aria-hidden
  it('holds five span.level-tile in div.deck-progress__tiles, hidden from VoiceOver', () => {
    const found = section(EIGHT);
    const grids = elements(found, 'deck-progress__tiles');
    expect(grids).toHaveLength(1);
    expect(grids[0]).toMatch(/^<div\b[^>]*\saria-hidden="true"/);
    expect(tiles(grids[0])).toHaveLength(5);
    expect(tiles(found)).toHaveLength(5); // none outside the grid
    expect(withoutHidden(found)).not.toContain('level-tile');
  });

  // request.md:162 "the count over the level name: Meet, Recognise, Build, Recall, Master"
  it('puts a count span over a name span in each tile, levels in order', () => {
    const got = tiles(section(EIGHT));
    expect(got.map((t) => t.name)).toEqual(NAMES);
    expect(got.map((t) => t.levels)).toEqual(LEVELS.map((l) => [`level-tile__count--${l}`]));
    for (const t of got) {
      expect(t.countFirst).toBe(true);
      expect([t.tag, t.countTag, t.nameTag]).toEqual(['span', 'span', 'span']);
    }
  });

  // Counts by hand; plan Tests: 2/2/2/1/1, all-Meet, all-Master (P1-5), 4-digit (1000 Meet)
  it.each([
    ['a 2/2/2/1/1 deck', EIGHT, ['2', '2', '2', '1', '1']],
    ['an all-Meet deck', [card('a'), card('b'), card('c')], ['3', '0', '0', '0', '0']],
    ['an all-Master deck', [card('a', 21), card('b', 60)], ['0', '0', '0', '0', '2']],
    ['a 1000-word Meet deck', deck(1000), ['1000', '0', '0', '0', '0']],
  ])('counts %s', (_, cards, counts) => {
    expect(tiles(section(cards)).map((t) => t.count)).toEqual(counts);
  });

  // Guard (passes today): the VoiceOver phrase is unchanged and is the only place names are read
  it('keeps the one VoiceOver phrase, names read once', () => {
    const heard = shown(withoutHidden(section(EIGHT)));
    expect(heard).toContain(EIGHT_PHRASE);
    for (const name of NAMES) expect(heard.split(name)).toHaveLength(2);
  });

  // Guard (passes today): request.md:150-151 Your journey stays the card's last element
  it('still ends the card with the Your journey button', () => {
    expect(section(EIGHT)).toMatch(/<button\b[^>]*>\s*Your journey\s*<\/button>\s*<\/section>$/);
  });

  // plan "Removed": the bar and the count-over-name grid go
  it('drops the old bar markup', () => {
    const found = section(EIGHT);
    for (const cls of ['bar', 'fill', 'grid', 'key', 'level', 'count', 'name'])
      expect(found).not.toMatch(new RegExp(`deck-progress__${cls}\\b`));
  });
});

describe('Your words tile styles (plan Step 1)', () => {
  const css = stylesheets();
  const rules = parse(splitReducedMotion(css).outside);
  const all = parse(css);
  const COUNT = '.level-tile__count';
  const px = (v: string | undefined) => Number(/^(\d+(?:\.\d+)?)px$/.exec(v ?? '')?.[1] ?? NaN);
  const paint = (selector: string) => [
    ...values(rules, selector, 'background'),
    ...values(rules, selector, 'background-color'),
  ];

  // request.md:148 levels keep their colours; shared rules with the chip dots (M14 14.3b-1: Meet
  // takes its level token, no longer the border grey)
  it.each([
    ['meet', 'var(--color-level-meet)'],
    ['recognise', 'var(--color-level-recognise)'],
    ['build', 'var(--color-level-build)'],
    ['recall', 'var(--color-level-recall)'],
    ['master', 'var(--color-level-master)'],
  ])('paints the %s count %s', (level, colour) => {
    expect(paint(`${COUNT}--${level}`)).toContain(colour);
  });

  // request.md:162 white count; plan: base ink on-tile, Master on-accent via the two-class rule
  it('inks counts on-tile, and Master on-accent with a two-class rule', () => {
    expect(values(rules, COUNT, 'color')).toContain('var(--color-on-tile)');
    expect(values(rules, `${COUNT}${COUNT}--master`, 'color')).toContain('var(--color-on-accent)');
  });

  // request.md:161 46px square; request.md:53/Q6 larger text: min sizes so it grows, never clips
  it('sizes the count at least 46px square by min sizes, no fixed width or height', () => {
    expect(px(values(rules, COUNT, 'min-width').at(-1))).toBeGreaterThanOrEqual(46);
    expect(px(values(rules, COUNT, 'min-height').at(-1))).toBeGreaterThanOrEqual(46);
    const props = decls(rules, (s) => s.startsWith(COUNT)).map(([p]) => p);
    expect(props).not.toContain('width');
    expect(props).not.toContain('height');
  });

  // request.md:25 WCAG AA: white on these tiles needs large text (3:1), so --text-lg bold
  it('sets the count in large text: var(--text-lg), weight 700 or more', () => {
    expect(values(rules, COUNT, 'font-size')).toContain('var(--text-lg)');
    const weight = values(rules, COUNT, 'font-weight').at(-1) ?? '';
    expect(weight === 'bold' || Number(weight) >= 700).toBe(true);
  });

  // plan P1-2: the column centres its count so the square isn't stretched to the column width
  it('centres each tile column', () => {
    expect(values(rules, '.level-tile', 'align-items')).toContain('center');
  });

  // request.md:134 motion rules; plan: the tiles have no motion at all
  it('gives no .level-tile rule a transition or animation', () => {
    const tileDecls = decls(all, (s) => s.includes('.level-tile'));
    expect(tileDecls.length).toBeGreaterThan(0);
    expect(tileDecls.map(([p]) => p).filter((p) => /^(transition|animation)/.test(p))).toEqual([]);
  });

  // request.md:53/Q6 320 pt: names wrap rather than clip; the column may shrink (min-width 0)
  it('lets level names wrap and columns shrink', () => {
    const tileDecls = decls(rules, (s) => s.includes('.level-tile'));
    expect(tileDecls).toContainEqual(['overflow-wrap', 'anywhere']);
    expect(values(rules, '.level-tile', 'min-width')).toContain('0');
  });
});
