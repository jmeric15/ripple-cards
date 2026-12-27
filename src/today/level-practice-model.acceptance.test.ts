import { describe, expect, it } from 'vitest';
import { openCardsOf } from '../cards/reverse';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, ready } from './fixtures';
import { DAY, DUE_TODAY, JOINED, JOINED_DONE, JOINED_DUE, LATER, MORNING } from './levelFixtures';
import { fresh, keysOf, ONLY_MASTER, schedule, today, word, words } from './levelFixtures';
import { JOINED_ALONE, JOINED_ONE, JOINED_RISEN, MORNING_DONE } from './levelFixtures';
import type { Ready } from './levelFixtures';
import { levelRounds, levelWords, todayRows } from './rounds';

// Acceptance, level practice LP1a, plan.md Step 1 "Rows model": todayRows(day, rounds, open) and
// levelWords(day, open, level) in rounds.ts. Expected behaviour comes only from request.md (the
// user's words; line numbers below), the names and signatures from plan.md :101-112.
// - request.md:13-15 "Today's rounds card lists Recognise, Build, Recall and Master every day, in
//   that order, whatever is queued … Sort still shows only when Recognise splits, as now. New words
//   keeps its row exactly as now."
// - :16 "A level with cards due works exactly as now." :17 "A level with nothing due shows
//   'Nothing due · N words' and 'Practise ›'." :20 "A level with no words shows a grey 'No words
//   here yet' row". :21-22 "A level whose few due cards joined another level's round (rounds under 4
//   cards merge) still offers Practise, and its row must not say 'Nothing due'; those cards stay in
//   the round they joined." :23-24 "up to 10 of that level's open words (not archived, not in a
//   paused deck), hardest first as Practise weak words orders them".
// A row's "N words" (:17) is read as the words Practise plays (:23): the open words at the level.
// Gate 1's answers (request.md:175-207, each "accepted your recommendation"), quoted where tested.

type Row = ReturnType<typeof todayRows>[number];
/** A row in words: "round 1", "empty master", "practise recall, 9 words", "practise recall, joined build". */
const summary = (row: Row): string => {
  if (row.kind === 'round') return `round ${row.index}`;
  if (row.kind === 'empty') return `empty ${row.level}`;
  if (row.joined) return `practise ${row.level}, joined ${row.joined.into}`;
  return `practise ${row.level}, ${row.words.length} words`;
};
const rowsOf = ({ day, cards }: Ready) =>
  todayRows(day!, levelRounds(day!, cards), cards).map(summary);
const LATER_RECALL = ['c-later0', 'c-later1', 'c-later2', 'c-later3'];
const roundsOf = ({ day, cards }: Ready) =>
  levelRounds(day!, cards).map((round) => [round.level, round.cards.length]);

describe('todayRows: every review level, in level order, whatever is queued (plan Step 1)', () => {
  // request.md:13-17; the mockup's morning frame :116-125. No Sort row: 12 don't split (:14-15).
  it("the mockup's morning: New words, Recognise and Build as now, then Recall and Master to practise", () => {
    expect(roundsOf(MORNING)).toEqual([
      ['new', 5],
      ['recognise', 12],
      ['build', 6],
    ]);
    expect(rowsOf(MORNING)).toEqual([
      ...['round 0', 'round 1', 'round 2'],
      ...['practise recall, 9 words', 'practise master, 6 words'],
    ]);
  });

  // request.md:13-14 "in that order, whatever is queued, so each level is always in the same place".
  it('only Master due: Recognise, Build and Recall come first, each offering practice', () => {
    expect(rowsOf(ONLY_MASTER)).toEqual([
      ...['practise recognise, 3 words', 'practise build, 4 words', 'practise recall, 2 words'],
      'round 0',
    ]);
  });

  // request.md:20. The shared fixtures' cards have no schedule: no review level has a word.
  it('a level with no words is an empty row: the shared fixtures, Recognise due', () => {
    expect(rowsOf(ready(deck(11)) as Ready)).toEqual([
      ...['round 0', 'empty build', 'empty recall', 'empty master'],
    ]);
  });
});

// request.md:14-15 "Sort still shows only when Recognise splits, as now"; :21-22 for Build. 16
// Recognise words with meanings of their own split on this day (level-rows-m14's fixture).
describe('Sort only when Recognise splits; a small Build joins Recognise, not Sort (plan Step 1)', () => {
  const later = Date.UTC(2026, 10, 20, 9);
  const recognise: StoredCard[] = Array.from({ length: 16 }, (_, i) => ({
    ...{ key: `r${i}`, front: `r${i}`, back: `meaning r${i}`, tags: [], archived: false },
    createdAt: 1,
  }));
  const build = words('build', 2, 'b', Date.UTC(2026, 9, 5, 6));
  const others = [...words('build', 2, 'b-later', later), ...words('recall', 4, 'c', later)];
  const SPLIT = today({ recognise, build }, [...recognise, ...build, ...others], {
    day: '2026-10-05',
  });

  // Deliberate guard (passes before the change): the day splits, and Build's 2 due cards stay in
  // the Recognise round they joined (request.md:22).
  it("(guard) the day splits into Recognise and Sort, with Build's 2 due cards in Recognise", () => {
    const rounds = levelRounds(SPLIT.day!, SPLIT.cards);
    expect(rounds.map((round) => round.level)).toEqual(['recognise', 'sort']);
    expect(keysOf(rounds[0].cards)).toEqual(expect.arrayContaining(keysOf(build)));
  });

  it('lists Recognise, Sort, Build (joined into Recognise), Recall, then Master (no words)', () => {
    expect(rowsOf(SPLIT)).toEqual([
      ...['round 0', 'round 1', 'practise build, joined recognise'],
      ...['practise recall, 4 words', 'empty master'],
    ]);
  });
});

describe('a level whose few due cards joined another round still offers Practise (plan Step 1)', () => {
  // Deliberate guard (passes before the change): request.md:22 "those cards stay in the round they
  // joined"; which words fall due is out of scope (:32-33).
  it("(guard) Recall's 2 due cards stay in Build's round of 7", () => {
    expect(roundsOf(JOINED)).toEqual([['build', 7]]);
    const [round] = levelRounds(JOINED.day!, JOINED.cards);
    expect(keysOf(round.cards)).toEqual(expect.arrayContaining(keysOf(JOINED_DUE.recall)));
  });

  // request.md:21-22, while Build's round is open and once it is done: never "Nothing due".
  it.each([
    ['open', JOINED],
    ['done', JOINED_DONE],
  ])("Build's round %s: Recall's row offers Practise, joined into Build", (_, state) => {
    expect(rowsOf(state)).toEqual([
      ...['practise recognise, 3 words', 'round 0', 'practise recall, joined build'],
      'empty master',
    ]);
  });

  // request.md:21-22 for each level of a chain: Recognise 1 and Build 1 due both end in Recall's
  // round (a small round joins the one before it; a small first round joins the next).
  it("a chain: Recognise 1 and Build 1 due both join Recall's round, and both offer Practise", () => {
    const due = {
      ...{
        recognise: words('recognise', 1, 'r', DUE_TODAY),
        build: words('build', 1, 'b', DUE_TODAY),
      },
      recall: words('recall', 6, 'c', DUE_TODAY),
    };
    const more = [...words('recognise', 3, 'r-later'), ...words('build', 3, 'b-later')];
    const chain = today(due, [...Object.values(due).flat(), ...more]);
    expect(roundsOf(chain)).toEqual([['recall', 8]]); // guard: all 8 stay in Recall's round
    expect(rowsOf(chain)).toEqual([
      ...['practise recognise, joined recall', 'practise build, joined recall'],
      ...['round 0', 'empty master'],
    ]);
  });
});

describe("levelWords: the level's open words, hardest first (plan Step 1)", () => {
  const NOTHING_DUE: DayRecord = { day: DAY, reviews: [], newCards: [], answered: {} };
  const levelKeys = (open: StoredCard[], level: Parameters<typeof levelWords>[2]) =>
    keysOf(levelWords(NOTHING_DUE, open, level));

  // request.md:24 "hardest first as Practise weak words orders them": slipping words (missed 2 or
  // more times after their first answer, not learnt) first, most misses first; then the rest least
  // stable first, ties by most misses, then key (README "Practise weak words"). Worked by hand:
  // c-f (3 misses), c-c (2), then c-e (0.5), c-d (1, 1 miss), c-b and c-g (1, by key), c-a (3).
  it("orders a level's words as Practise weak words does", () => {
    const recall = [
      ...[word('c-a', 'recall', { stability: 3 }), word('c-b', 'recall', { stability: 1 })],
      word('c-c', 'recall', { stability: 3, lapses: 2 }),
      word('c-d', 'recall', { stability: 1, lapses: 1 }),
      word('c-e', 'recall', { stability: 0.5 }),
      word('c-f', 'recall', { stability: 2, lapses: 3 }),
      word('c-g', 'recall', { stability: 1 }),
    ];
    expect(levelKeys(recall, 'recall')).toEqual(['c-f', 'c-c', 'c-e', 'c-d', 'c-b', 'c-g', 'c-a']);
  });

  // request.md:23 "that level's open words (not archived …)"; "words", not cards, as Practise weak
  // words takes them (:24), so a back-to-front card is left out; a word never answered is at no
  // review level. Paused decks are already out of `open` (openCardsOf), as Today passes it.
  it("takes only the level's forward, unarchived words", () => {
    const spanish: StoredCard = {
      ...word('es-perro', 'master', { stability: 40, deck: 'Spanish' }),
      reverse: { schedule: schedule('recall', LATER, 0.1) },
    };
    const cards = [
      ...[word('c0', 'recall', { stability: 2 }), word('c1', 'recall', { stability: 4 })],
      word('c-archived', 'recall', { stability: 0.2, archived: true }),
      ...[word('b0', 'build'), word('m0', 'master', { stability: 30 }), spanish, ...fresh(1)],
    ];
    const open = openCardsOf(cards, [], ['Spanish']);
    expect(keysOf(open)).toContain('rev:es-perro'); // the reverse is open, at Recall
    expect(levelKeys(open, 'recall')).toEqual(['c0', 'c1']);
    expect(levelKeys(open, 'master')).toEqual(['m0', 'es-perro']);
    expect([levelKeys(open, 'build'), levelKeys(open, 'recognise')]).toEqual([['b0'], []]);
  });

  // request.md:17 "Nothing due · N words" counts them all; only the round (:23) stops at 10.
  it("gives all of a level's words, 12 of 12, not only the 10 practice plays", () => {
    expect(levelWords(NOTHING_DUE, words('recall', 12, 'c'), 'recall')).toHaveLength(12);
  });

  // Gate 1 G10 (request.md:201-202): "Practice leaves out the day's cards still waiting
  // unanswered." Once answered they are the level's words again (practice saves nothing).
  it("leaves out the day's cards still waiting unanswered (Gate 1 G10)", () => {
    const at = ({ day, cards }: Ready, level: Parameters<typeof levelWords>[2]) =>
      keysOf(levelWords(day!, cards, level)).sort();
    expect(at(JOINED, 'recall')).toEqual(LATER_RECALL); // Recall's 2 wait in Build's round
    expect(at(JOINED_DONE, 'recall')).toEqual([...LATER_RECALL, 'c0', 'c1'].sort());
    expect(at(MORNING, 'recognise')).toEqual([]); // all 12 wait in Recognise's round
    expect(at(MORNING_DONE, 'recognise')).toHaveLength(12);
  });
});

type PractiseRow = Extract<Row, { kind: 'practise' }>;
const practiseRow = ({ day, cards }: Ready, level: string) =>
  todayRows(day!, levelRounds(day!, cards), cards).find(
    (row): row is PractiseRow => row.kind === 'practise' && row.level === level,
  );

// Gate 1 G1 (request.md:181-183): '"2 due in Build · 9 words" (unanswered joined cards; "Done in
// Build · 9 words" once all are answered)', and (:205-207) "a joined row reads "Done in X" once
// its round is done". G10 (:201-202): the row's words leave out its cards while they wait.
describe('a joined row counts its cards still due in the round they joined (Gate 1 G1, G10; plan Step 1)', () => {
  it.each([
    ['none of the 2 answered', 2, JOINED, LATER_RECALL],
    ["Build's 5 and 1 of Recall's 2 answered", 1, JOINED_ONE, [...LATER_RECALL, 'c0']],
    ["Build's round done", 0, JOINED_DONE, [...LATER_RECALL, 'c0', 'c1']],
  ])("%s: Recall's row is joined into Build with %i left", (_, left, state, recall) => {
    const row = practiseRow(state, 'recall');
    expect(row?.joined).toEqual({ into: 'build', left });
    expect(keysOf(row?.words ?? []).sort()).toEqual([...recall].sort());
  });

  // Gate 1 G5 (request.md:190-192): "A joined level with no word to practise. Options: its joined
  // meta on a row that isn't a button · "No words here yet". Picked: its joined meta, not a
  // button": still the joined row (no words), never an empty one. Recall's 2, once answered right,
  // are Master's words now.
  it.each([
    ["waiting in Build's round", JOINED_ALONE, 2, 'empty master'],
    ['answered, gone up to Master', JOINED_RISEN, 0, 'practise master, 2 words'],
  ])(
    "Recall's only words %s: its joined row stays, with no words (Gate 1 G5)",
    (_, state, left, m) => {
      const rows = ['empty recognise', 'round 0', 'practise recall, joined build', m];
      expect(rowsOf(state)).toEqual(rows);
      const recall = practiseRow(state, 'recall');
      expect(recall).toMatchObject({ words: [], joined: { into: 'build', left } });
    },
  );
});
