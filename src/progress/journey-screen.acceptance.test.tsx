import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { Level } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, shown } from '../today/fixtures';
import { buttons, text } from '../today/testVnodes';
import { JourneyScreen } from './JourneyScreen';

// Acceptance, plan.md Step 1 "JourneyScreen" (items 1-5) with "Changes after plan review r1"
// (C1 sparkle fill, C3 LevelChip, C5 marker numbers). request.md "Mockup (Journey.dc.html)": steps
// card, bar between stops, "what a step is", Word levels (gap · game · count), Stops list.
// Steps by hand: a card with best b gives b − 1 steps, archived too; no best and no schedule gives 0.
// Stops: Drop 20, Puddle 60, Stream 120, Brook 200, Pond 300, Lake 420, River 560, Bay 720, Sea 880,
// Ocean 1050, then Ocean 2 1200, Ocean 3 1350 (every 150). Levels count live words by their gap now.
const DAY = 86_400_000;
const sched = (gapDays: number) => ({
  ...{ lastReview: 0, due: gapDays * DAY, stability: 1, difficulty: 5, reps: 1, lapses: 0 },
});
const card = (key: string, best?: Level, gapDays?: number, archived = false): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived, createdAt: 1 },
  ...(best === undefined ? {} : { best }),
  ...(gapDays === undefined ? {} : { schedule: sched(gapDays) }),
});
const many = (n: number, p: string, best?: Level, gap?: number, archived = false) =>
  Array.from({ length: n }, (_, i) => card(`${p}${i}`, best, gap, archived));
const dayOf = (stepsAtStart?: number): DayRecord => ({
  ...{ day: '2026-03-10', reviews: [], newCards: [], answered: {} },
  ...(stepsAtStart === undefined ? {} : { stepsAtStart }),
});

// Live: 2 Meet (0), 3 Recognise gap 1 d best 2 (3), 4 Build gap 4 d best 3 (8), 5 Recall gap 10 d
// best 4 (15), 6 Master gap 30 d best 5 (24) = 50 steps. Archived: 32 Master best 5 (128) + 1 gap
// 1 d best 2 (1) = 129. 179 steps → Stream reached, 21 to Brook; counts 2/3/4/5/6 (archived would
// make them 2/4/4/5/38).
const AT_179 = [
  ...[...many(2, 'm'), ...many(3, 'r', 2, 1), ...many(4, 'b', 3, 4), ...many(5, 'c', 4, 10)],
  ...[...many(6, 'x', 5, 30), ...many(32, 'z', 5, 30, true), card('y', 2, 1, true)],
];
const AT_1050 = [...many(262, 'o', 5), card('p', 3)]; // 1048 + 2
const AT_1250 = [...many(312, 'o', 5), card('p', 3)]; // 1248 + 2

const page = (cards: StoredCard[], day?: DayRecord) =>
  renderToString(<JourneyScreen cards={cards} day={day} onBack={() => {}} />);
const openTag = (el: string) => el.slice(0, el.indexOf('>') + 1);
const itemsOf = (list: string) => list.split(/(?=<li\b)/).slice(1);
/** What VoiceOver reads: the markup without its aria-hidden subtrees. */
const heard = (markup: string): string => {
  const open = /<(\w+)\b[^>]*aria-hidden="true"[^>]*>/.exec(markup);
  if (!open) return shown(markup).replace(/ ,/g, ',');
  const re = new RegExp(`<${open[1]}\\b[^>]*>|</${open[1]}>`, 'g');
  re.lastIndex = open.index + open[0].length;
  let [depth, end] = [1, re.lastIndex];
  for (let t = re.exec(markup); t && depth > 0; t = re.exec(markup)) {
    depth += t[0].startsWith('</') ? -1 : 1;
    end = re.lastIndex;
  }
  return heard(markup.slice(0, open.index) + markup.slice(end));
};

describe('layout (plan Step 1 items 1-5)', () => {
  it('starts with h2.screen-title "Your journey" (focus target); steps, levels, stops, Back', () => {
    const html = page(AT_179, dayOf(165));
    const h2 = html.indexOf('<h2');
    expect(shown(html.slice(0, h2))).toBe(''); // a wrapper may come first, but no content
    expect(openTag(html.slice(h2))).toMatch(/^(?=.*\bscreen-title\b)(?=.*data-focus="screen")/);
    expect(shown(html.slice(h2, html.indexOf('</h2>')))).toBe('Your journey');
    const at = ['journey-steps', '>Word levels<', 'journey-levels', '>Stops<', 'journey-stops'];
    const order = [...at.map((s) => html.indexOf(s)), html.lastIndexOf('<button')];
    expect(order.every((i) => i > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('a ghost Back button calls onBack', () => {
    const onBack = vi.fn();
    const all = buttons(<JourneyScreen cards={AT_179} day={dayOf(165)} onBack={onBack} />);
    const back = all.filter((b) => text(b).trim() === 'Back');
    expect(back).toHaveLength(1);
    expect(String(back[0].props['class' as never])).toMatch(/\bbtn--ghost\b/);
    back[0].props.onClick?.();
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('steps card (plan Step 1 item 2; r1 C1)', () => {
  // By the big number: the cards and day; 1 step gained none (start 1), 19 gained all (start 0).
  const SETS: Record<string, [StoredCard[], DayRecord | undefined]> = {
    '179 steps': [AT_179, dayOf(165)],
    '20 steps': [many(20, 'd', 2), dayOf()],
    '0 steps': [[card('n')], undefined],
    '1 step': [[card('s', 2)], dayOf(1)],
    '19 steps': [many(19, 'd', 2), dayOf(0)],
  };
  it.each([
    ['179 steps', '+14 today', 'Stream · 120|Brook · 200', '21 steps to Brook', 59 / 80],
    ['20 steps', '', 'Drop · 20|Puddle · 60', '40 steps to Puddle', 0],
    ['0 steps', '', 'Start · 0|Drop · 20', '20 steps to Drop', 0],
    ['1 step', '', 'Start · 0|Drop · 20', '19 steps to Drop', 1 / 20],
    ['19 steps', '+19 today', 'Start · 0|Drop · 20', '1 step to Drop', 19 / 20],
  ])('%s: pill "%s", bar %s, hidden "%s", fill %d', (big, pill, labels, hidden, fill) => {
    const steps = elements(page(...SETS[big]), 'journey-steps')[0] ?? '';
    expect(shown(steps)).toMatch(new RegExp(`^${big} `));
    if (pill) expect(shown(steps)).toContain(pill);
    else expect(shown(steps)).not.toMatch(/today/);
    for (const label of labels.split('|')) {
      expect(shown(steps)).toContain(label);
      expect(heard(steps)).not.toContain(label);
    }
    expect(elements(steps, 'visually-hidden').map(shown)).toContain(hidden);
    const bar = elements(steps, 'journey-bar')[0] ?? '';
    expect(openTag(bar)).toContain('aria-hidden="true"');
    expect(Number(/scaleX\(\s*([\d.]+)\s*\)/.exec(bar)?.[1])).toBeCloseTo(fill, 4);
  });

  it('says what a step is', () => {
    expect(shown(page(AT_179, dayOf(165)))).toContain(
      'A step is one of your words reaching a level for the first time. Steps never go back, even after a miss.',
    );
  });
});

describe('word levels (plan Step 1 item 3; r1 C3)', () => {
  const html = page(AT_179, dayOf(165));
  const rows = itemsOf(elements(html, 'journey-levels')[0] ?? '');

  it('has the heading, its line and five LevelChip rows', () => {
    expect(html).toMatch(/<h2\b[^>]*>Word levels<\/h2>/);
    expect(shown(html)).toContain('Each word climbs as its gap to the next review grows');
    expect(rows).toHaveLength(5);
    expect(elements(html, 'level-chip')).toHaveLength(5);
  });

  it.each([
    [0, 'meet', 'Meet', 'Not answered yet · New-word intro, then matching pairs', 2],
    [1, 'recognise', 'Recognise', 'Gap under 3 days · Multiple choice', 3],
    [2, 'build', 'Build', '3 days or more · Spell the word', 4], // M9 7.4; M13 13.4 renamed
    [3, 'recall', 'Recall', '7 days or more · Typing', 5],
    [4, 'master', 'Master', '21 days or more · Typing', 6],
  ])('row %i: level-chip--%s %s, gap · game, live count %i', (i, css, name, gapGame, count) => {
    const li = rows[i] ?? '';
    expect(elements(li, `level-chip--${css}`).map(shown)).toEqual([name]);
    expect(shown(li)).toContain(gapGame);
    // Code review r1 #1: VoiceOver hears the unit after the bare count.
    expect(shown(li)).toMatch(new RegExp(`\\b${count} words$`));
  });

  it('one word at a level reads "1 word"', () => {
    const [meet] = itemsOf(elements(page([card('solo')]), 'journey-levels')[0] ?? '');
    expect(shown(meet ?? '')).toMatch(/\b1 word$/);
  });
});

describe('stops (plan Step 1 item 4)', () => {
  const stops = (cards: StoredCard[]) => {
    const html = page(cards);
    expect(html).toMatch(/<h2\b[^>]*>Stops<\/h2>/);
    const list = elements(html, 'journey-stops')[0] ?? '';
    expect(list).toMatch(/^<ol\b/);
    return itemsOf(list);
  };
  const NAMES = ['Drop', 'Puddle', 'Stream', 'Brook', 'Pond', 'Lake', 'River', 'Bay', 'Sea'];
  const AT = [20, 60, 120, 200, 300, 420, 560, 720, 880, 1050, 1200, 1350];
  /** `len` stops, the first `reached` reached, the next `toGo` away. */
  const want = (len: number, reached: number, toGo: number) =>
    [...NAMES, 'Ocean', 'Ocean 2', 'Ocean 3'].slice(0, len).map((name, i) => {
      const note = i < reached ? ' · reached' : i === reached ? ` · ${toGo} to go` : '';
      return `${name}, ${AT[i]} steps${note}`;
    });

  it.each([
    ['179: Stream reached, Brook next, ten stops', AT_179, want(10, 3, 21)],
    ['1050: Ocean reached, Ocean 2 next, 11 stops', AT_1050, want(11, 10, 150)],
    ['1250: Ocean 2 reached, runs to Ocean 3', AT_1250, want(12, 11, 100)],
  ])('%s; each li reads "<name>, <note>", markers unread', (_, cards, read) => {
    expect(stops(cards).map(heard)).toEqual(read);
  });

  it('markers show ✓ when reached, else the stop number, and are aria-hidden', () => {
    const li = stops(AT_179);
    expect(shown(li[2])).toContain('✓');
    expect(shown(li[3])).toMatch(/\b4\b/);
    expect(shown(li[4])).toMatch(/\b5\b/);
    for (const item of li) expect(heard(item)).not.toMatch(/✓|^\d/);
  });
});
