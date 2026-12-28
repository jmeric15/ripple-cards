import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnPace } from '../schedule/pace';
import type { Schedule } from '../schedule/scheduler';
import type { ReviewGame } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown, voiced } from './fixtures';
import { levelRounds, roundAt, type RoundLevel } from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, 15.8 "Your own pace", plan v2 Step 4 (rows read the pace: rounds.ts, TodayScreen.tsx).
// Sources:
// - milestone plan ripple-m13-16-plan.md:148-151 (15.8): "Per stored game, the median gap … else
//   defaults; new words keep the default (intros aren't logged). Rows and the queue read it".
// - design ripple-m13-16-design.md:46-47: review time "estimated per level (today's per-game
//   seconds; later from the user's own answer times)"; :51 "Reviews fill your 15-min goal".
// - plan v2 Step 4 (plan.md:72-80): "levelRounds(day, cards, pace: OwnPace = {}) → liveRound: an
//   unanswered card's seconds are SECONDS.new for an intro, pace[games[key]] for a review when the
//   pace has its stored game, else secondsFor(stage) (today's seconds by played game). `estimate`
//   stays … TodayScreen passes `state.pace` to levelRounds, newWordsWhy, tomorrowCount and queueFor
//   at :1096; roundAt passes `state.pace`." Step 3: "TodayState gains pace?: OwnPace, absent =
//   defaults".
// - plan "Tests the acceptance agent should cover" (plan.md:122-123): "one Today render with
//   `state.pace` set: the row minutes, the Today line, the reason, Tomorrow and the empty day's note
//   move off the defaults".
// Today's seconds by played game (SECONDS, schedule/pace.ts): multiple choice 8, Typing with a hint
// 12, Typing 15; a new word 20. A 15-min goal is 900 s; a batch of 5 new words is 100 s, at most 10.
// Every back holds the meaning "shared", so no word has a false meaning (no Swipe, no Sort round)
// nor an example (no Pick the word), as in level-rows.acceptance.
const DAY_MS = 86_400_000;
const MAR = (d: number, h = 0) => Date.UTC(2026, 2, d, h);
const TODAY = '2026-03-10';
const SLOW: OwnPace = { choice: 15 };
type Ready = Extract<TodayState, { status: 'ready' }>;

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MAR(10, 12));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const pad = (i: number, width = 2) => String(i).padStart(width, '0');
const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}; shared`, tags: [], archived: false, createdAt: 1 },
  ...extra,
});
// A one-day interval: a Recognise review, which plays multiple choice.
const choiceSchedule = (due: number): Schedule => ({
  ...{ due, lastReview: due - DAY_MS },
  ...{ stability: 1, difficulty: 5, reps: 1, lapses: 0 },
});
const reviews = (n: number, due: number) =>
  Array.from({ length: n }, (_, i) => card(`r${pad(i)}`, { schedule: choiceSchedule(due) }));
// Never answered, imported after the reviews: n00, n01, …
const unseen = (n: number) =>
  Array.from({ length: n }, (_, i) => card(`n${pad(i)}`, { createdAt: 10 + i }));

describe('levelRounds times each round by the pace (plan Step 4)', () => {
  // One day with a round per level: 5 new words (n*), 10 Recognise reviews (r*, stored choice), 4
  // Build reviews (b*, stored unscramble) whose words make no Spell the word puzzle, so they play
  // multiple choice, 4 Recall reviews (c*, stored hint, no example: Typing with a hint), 5 Master
  // reviews (m*, stored typing). No round is under 4 cards, so none merges.
  const STORED: [string, ReviewGame, number][] = [
    ['r', 'choice', 10],
    ['b', 'unscramble', 4],
    ['c', 'hint', 4],
    ['m', 'typing', 5],
  ];
  const games: Record<string, ReviewGame> = Object.fromEntries(
    STORED.flatMap(([prefix, game, n]) =>
      Array.from({ length: n }, (_, i): [string, ReviewGame] => [`${prefix}${i}`, game]),
    ),
  );
  const newWords = ['n0', 'n1', 'n2', 'n3', 'n4'];
  // One letter repeated makes no puzzle (suitsUnscramble needs two different letters).
  const NO_PUZZLE = ['aa', 'bb', 'cc', 'dd'];
  const cards = [...Object.keys(games), ...newWords].map((key) =>
    card(key, key.startsWith('b') ? { front: NO_PUZZLE[Number(key.slice(1))] } : {}),
  );
  const day = (answered: string[] = []): DayRecord => ({
    ...{ day: TODAY, reviews: Object.keys(games), newCards: newWords, games },
    answered: Object.fromEntries(answered.map((key) => [key, 'right' as const])),
  });
  const estimates = (rounds: ReturnType<typeof levelRounds>) =>
    Object.fromEntries(rounds.map((round) => [round.level, round.estimate]));

  // Each row worked by hand. New words: 5 × 20 = 100 s whatever the pace (milestone plan :150 "new
  // words keep the default"). Recognise: 10 × 8 = 80 s, or 10 × the choice pace. Build: played as
  // multiple choice, 4 × 8 = 32 s, unless the pace has its stored game (unscramble). Recall:
  // 4 × 12 = 48 s, or 4 × the hint pace. Master: 5 × 15 = 75 s, or 5 × the typing pace.
  it.each<[string, OwnPace, Partial<Record<RoundLevel, number>>]>([
    [
      'the defaults ({}; passes before the change)',
      {},
      { new: 100, recognise: 80, build: 32, recall: 48, master: 75 },
    ],
    [
      'a measured 15 s choice (Build keeps its played game’s 8 s)',
      SLOW,
      { new: 100, recognise: 150, build: 32, recall: 48, master: 75 },
    ],
    [
      'a measured 20 s Spell the word',
      { unscramble: 20 },
      { new: 100, recognise: 80, build: 80, recall: 48, master: 75 },
    ],
    [
      'a measured 9 s hint',
      { hint: 9 },
      { new: 100, recognise: 80, build: 32, recall: 36, master: 75 },
    ],
    [
      'a measured 30 s typing',
      { typing: 30 },
      { new: 100, recognise: 80, build: 32, recall: 48, master: 150 },
    ],
  ])('under %s, each round’s seconds', (_, pace, seconds) => {
    expect(estimates(levelRounds(day(), cards, pace))).toEqual(seconds);
  });

  // plan Step 4 "an unanswered card's seconds": 4 of 10 Recognise answered, 6 × 15 = 90 s.
  it('only unanswered cards count: 6 of 10 Recognise left at 15 s → 90 s', () => {
    const rounds = levelRounds(day(['r0', 'r1', 'r2', 'r3']), cards, SLOW);
    expect(rounds.find((round) => round.level === 'recognise')?.estimate).toBe(90);
  });

  // plan Step 4 "levelRounds(day, cards, pace: OwnPace = {})": no pace is the defaults (control).
  it('with no pace given, the defaults', () => {
    expect(estimates(levelRounds(day(), cards))).toEqual(estimates(levelRounds(day(), cards, {})));
  });

  // plan Step 4 "roundAt passes `state.pace`": the round Today opens carries the paced estimate.
  it("roundAt reads state.pace: the Recognise round's estimate at 15 s is 150 s", () => {
    const state: Ready = { status: 'ready', day: day(), cards, streak: 0, pace: SLOW };
    expect(roundAt(state, 1)?.round.estimate).toBe(150);
  });
});

describe("Today's view reads state.pace (plan Step 4)", () => {
  const view = (state: Ready) =>
    renderToString(<TodayView {...props(state)} goal={{ minutes: 15 }} />);
  const withPace = (state: Ready, pace: OwnPace | undefined): Ready =>
    pace ? { ...state, pace } : state;

  // A day in progress: 60 Recognise reviews (stored choice), none answered, no new words, 12 words
  // waiting. At the defaults 60 × 8 = 480 s: the row says 8 min, the Today line 8 min, and the goal
  // leaves room (a day built before the words came, 15.7 branch 6: no reason row). At a measured 15 s
  // they are 900 s: 15 min, and the reviews fill the 15-min goal (design :51).
  const fullDay: DayRecord = {
    ...{ day: TODAY, reviews: reviews(60, MAR(10, 8)).map((c) => c.key), newCards: [] },
    games: Object.fromEntries(reviews(60, MAR(10, 8)).map((c) => [c.key, 'choice' as const])),
    answered: {},
  };
  const inProgress: Ready = {
    ...{ status: 'ready', day: fullDay, streak: 0 },
    cards: [...reviews(60, MAR(10, 8)), ...unseen(12)],
  };
  it.each<[string, OwnPace | undefined, string, string, string[]]>([
    [
      'no pace (the defaults; passes before the change)',
      undefined,
      '60 cards · 8 min',
      '60 cards left · 8 min',
      [],
    ],
    [
      'a measured 15 s a choice review',
      SLOW,
      '60 cards · 15 min',
      '60 cards left · 15 min',
      ['Reviews fill your 15-min goal'],
    ],
  ])('%s: the Recognise row, the Today line and the reason', (_, pace, row, line, reason) => {
    const markup = view(withPace(inProgress, pace));
    const rows = elements(markup, 'round-row__button').map(voiced);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain(row);
    expect(elements(markup, 'today-job__count').map(shown)).toEqual([line]);
    // Level practice LP1b: levels with no words are grey too; the reason is New words' off row's.
    const off = elements(markup, 'round-row--off').filter((el) =>
      el.includes('No new words today'),
    );
    expect(off.map((el) => shown(elements(el, 'round-row__meta')[0] ?? ''))).toEqual(reason);
  });

  // Day complete: today's one review t0 answered (next due in 10 days); 50 reviews fall due tomorrow
  // and 12 words wait. Tomorrow: 50 + 10 = 60 at the defaults (400 s), 50 + 5 = 55 at 15 s (750 s).
  const done: Ready = {
    ...{ status: 'ready', streak: 1 },
    day: {
      day: TODAY,
      reviews: ['t0'],
      newCards: [],
      games: { t0: 'choice' },
      answered: { t0: 'right' },
    },
    cards: [
      card('t0', { schedule: choiceSchedule(MAR(20, 8)) }),
      ...reviews(50, MAR(11, 8)),
      ...unseen(12),
    ],
  };
  it.each<[string, OwnPace | undefined, string]>([
    ['no pace (the defaults; passes before the change)', undefined, 'About 60 cards tomorrow'],
    ['a measured 15 s a choice review', SLOW, 'About 55 cards tomorrow'],
  ])('%s (%j): Tomorrow says "%s"', (_, pace, line) => {
    // LT1: the count is the line under Day complete.
    expect(elements(view(withPace(done, pace)), 'today-complete__note').map(shown)).toEqual([line]);
  });

  // A day with nothing to do (built before 72 cards came: they wait for tomorrow), so Today shows
  // "Nothing due today" over when cards come next. Tomorrow 60 reviews fall due: at the defaults
  // 480 s leave room for new words ("New cards join tomorrow's queue."); at 15 s they fill the goal,
  // so the note names the next review's date, Wednesday 11 March.
  const empty: Ready = {
    ...{ status: 'ready', streak: 0 },
    day: { day: TODAY, reviews: [], newCards: [], answered: {} },
    cards: [...reviews(60, MAR(11, 8)), ...unseen(12)],
  };
  it.each<[string, OwnPace | undefined, string]>([
    [
      'no pace (the defaults; passes before the change)',
      undefined,
      "New cards join tomorrow's queue.",
    ],
    ['a measured 15 s a choice review', SLOW, 'Next review: Wednesday 11 Mar'],
  ])("%s (%j): the empty day's note says %j", (_, pace, note) => {
    const text = shown(view(withPace(empty, pace)));
    expect(text).toContain('Nothing due today');
    expect(text).toContain(note);
  });
});
