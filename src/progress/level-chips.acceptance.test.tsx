import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import { levelCss, levelRise } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { classes, elements, text, type ElementNode } from '../today/testVnodes';
import { WordListView } from '../words/WordList';

// Acceptance, plan.md step 1 ("levelRise + LevelChip + Word list chip"). request.md:84 (the
// deliverable): "a level chip (name + colour) on each Word list row and a chip in the answer panel
// ... when an answer raises the word's best level; nothing on a drop". plan.md Decisions: levelRise
// = {from: bestLevel(card), to: bestAfter(card, outcome, at)} when to > from, else undefined; Word
// list ACTIVE rows show the level NOW (levelOf) with a visually-hidden "Level "; archived rows none.
//
// Expected levels were found by probing bestAfter in a scratch copy at base c1ae70c (answering at
// NOW on a schedule due at NOW): new card recognised → 2, right → 3, typo → 2, wrong → 1;
// GAP1 (1 d gap, stability 1) right → 3; GAP4 (4 d gap, stability 2, level 3 Build) recognised → 4.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 22, 3);
const sched = (days: number, stability: number): Schedule => ({
  ...{ due: NOW, lastReview: NOW - days * DAY, stability, difficulty: 5, reps: 3, lapses: 0 },
});
const GAP1 = sched(1, 1); // level 2, Recognise
const GAP4 = sched(4, 2); // level 3, Build
const MASTER = sched(30, 30); // level 5
const card = (extra: Partial<StoredCard> & { best?: number } = {}): StoredCard =>
  ({
    ...{ key: 'front:hola', front: 'hola', back: 'hello', tags: [], archived: false },
    ...{ createdAt: 1 },
    ...extra,
  }) as StoredCard;

describe('levelRise: the best level before and after, only when it rises (plan step 1)', () => {
  // plan step 1 "right on a new card → 1→3"
  it('a right answer on a new card rises Meet → Build', () => {
    expect(levelRise(card(), 'right', NOW)).toEqual({ from: 1, to: 3 });
  });

  // a pick (recognised) on a new word: the answer panel's "Meet → Recognise · +1 step"
  it('a recognised answer on a new card rises Meet → Recognise', () => {
    expect(levelRise(card(), 'recognised', NOW)).toEqual({ from: 1, to: 2 });
  });

  // plan step 1 "recognised Recognise→Build edge"
  it('a right answer on a 1-day Recognise card rises Recognise → Build', () => {
    expect(levelRise(card({ schedule: GAP1 }), 'right', NOW)).toEqual({ from: 2, to: 3 });
  });

  // request.md:84 "Build → Recall · +1 step"
  it('a recognised answer on a 4-day Build card rises Build → Recall', () => {
    expect(levelRise(card({ schedule: GAP4 }), 'recognised', NOW)).toEqual({ from: 3, to: 4 });
  });

  // plan step 1 "wrong → undefined"; C6: a missed new word earns no step
  it.each([
    ['a new card', card()],
    ['a Build card', card({ schedule: GAP4 })],
  ])('a wrong answer on %s gives nothing', (_, c) => {
    expect(levelRise(c, 'wrong', NOW)).toBeUndefined();
  });

  // plan step 1 "a card with best 5 dropping → undefined"; request.md:84 "nothing on a drop"
  it('a Master-best card answered wrong gives nothing', () => {
    expect(levelRise(card({ schedule: MASTER, best: 5 }), 'wrong', NOW)).toBeUndefined();
  });

  it('a card whose stored best (5) is above what the answer reaches gives nothing', () => {
    expect(levelRise(card({ schedule: GAP4, best: 5 }), 'recognised', NOW)).toBeUndefined();
  });

  // plan step 1 "same level → undefined": best 4 stored, the answer reaches 4
  it('an answer that reaches the stored best exactly gives nothing', () => {
    expect(levelRise(card({ schedule: GAP4, best: 4 }), 'recognised', NOW)).toBeUndefined();
  });
});

describe('levelCss and LevelChip (plan Decisions, "Reuse (R1 N3)")', () => {
  // plan: levelCss(level) = LEVEL_NAMES name lower-cased
  it.each([
    [1, 'meet'],
    [2, 'recognise'],
    [3, 'build'],
    [4, 'recall'],
    [5, 'master'],
  ] as const)('levelCss(%i) is %s', (level, css) => {
    expect(levelCss(level)).toBe(css);
  });

  // plan: `<span class="level-chip level-chip--{css}">` = a dot + the level name
  it.each([
    [1, 'Meet', 'meet'],
    [4, 'Recall', 'recall'],
    [5, 'Master', 'master'],
  ] as const)('LevelChip %i shows "%s" with class level-chip--%s', async (level, name, css) => {
    const { LevelChip } = await import('./LevelChip');
    const markup = renderToString(<LevelChip level={level} />);
    expect(markup).toMatch(new RegExp(`class="[^"]*\\blevel-chip\\b[^"]*"`));
    expect(markup).toMatch(new RegExp(`class="[^"]*\\blevel-chip--${css}\\b[^"]*"`));
    expect(markup.replace(/<[^>]*>/g, '').trim()).toBe(name);
  });
});

describe('Word list rows show the level now (plan step 1; plan "Word list row (R1 N4)")', () => {
  type Props = Parameters<typeof WordListView>[0];
  const word = (front: string, extra: Partial<StoredCard> & { best?: number } = {}) =>
    card({ key: `front:${front}`, front, back: `${front} back`, ...extra });
  const NEW = word('nuevo');
  const RECALL = word('recuerdo', { schedule: sched(8, 8) }); // an 8-day gap: typed, level 4
  const OLD = word('viejo', { schedule: MASTER });
  // A lapse: best 5 kept, but the schedule now gives level 2. The row shows the level NOW.
  const LAPSED = word('caído', { schedule: GAP1, best: 5 });
  const SHELVED = word('guardado', { schedule: MASTER, archived: true });
  const DAYREC: DayRecord = { day: '2026-12-22', reviews: [], newCards: [], answered: {} };
  const noop = () => {};
  const props: Props = {
    ...{ cards: [NEW, RECALL, OLD, LAPSED, SHELVED], day: DAYREC, now: NOW, query: '' },
    ...{ onQuery: noop, onEdit: noop, onUndo: noop, onUnarchive: noop, onBack: noop },
    onDecks: noop, // M10 8.2a: the Word list's Decks button
  };
  const all = () => elements(WordListView(props));
  const row = (c: StoredCard) =>
    all().find((el) => el.props['data-focus'] === 'word' && el.props['data-key'] === c.key);
  const chips = (el: ElementNode | undefined) =>
    el ? elements(el.props.children).filter((e) => classes(e).includes('level-chip')) : [];

  beforeEach(() => vi.stubEnv('TZ', 'Europe/London'));
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['a new word', 'Meet', NEW],
    ['an 8-day word', 'Recall', RECALL],
    ['a 30-day word', 'Master', OLD],
    ['a lapsed word with best Master', 'Recognise', LAPSED],
  ])('%s shows one chip reading %s', (_, name, c) => {
    const found = chips(row(c));
    expect(found).toHaveLength(1);
    expect(text(found[0]).replace(/\s+/g, ' ').trim()).toBe(name);
  });

  // plan: the row's button reads "… Level Recall" (visually-hidden "Level ")
  it('the row button reads "Level Recall", with "Level" visually hidden', () => {
    const r = row(RECALL);
    expect(text(r).replace(/\s+/g, ' ')).toMatch(/Level ?Recall/);
    const hidden = elements(r?.props.children).filter((e) =>
      classes(e).includes('visually-hidden'),
    );
    expect(hidden.map((e) => text(e).trim())).toContain('Level');
  });

  // plan: "Archived rows unchanged (they have Unarchive there)"
  it('archived rows have no level chip', () => {
    const archived = all().filter((el) => classes(el).includes('word-row--archived'));
    expect(archived).toHaveLength(1);
    expect(chips(archived[0])).toEqual([]);
    expect(text(archived[0])).not.toMatch(/Master/);
  });
});
