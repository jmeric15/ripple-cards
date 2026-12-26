import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayState } from '../today/todayActions';
import { screenFor, TodayView } from '../today/TodayScreen';
import type { StatsState } from './statsActions';
import { StatsView } from './StatsScreen';
import { OPTIONAL_ICON } from '../design/testReading';

// Sources: request.md "4. A streak and simple progress stats"; plan item 11 "cards by state, a
// 7-day forecast, a 30-day accuracy figure and a small heatmap"; plan.md step 3 (lines 49–83).
// Tokyo: NOW is 12:00 on Tue 2026-03-10. The worked deck, counted by hand:
//   New 3 (n1–n3); Learning 2 (l1, l2: reviewed Mon 12:00, due Thu 12:00, a 3-day interval);
//   Mature 1 (m1: a 59-day interval, overdue → today); x is archived.
//   Forecast: Today 1, Wed 0, Thu 2, Fri–Mon 0.
//   Answers: Mon 2 right; Tue right, slow, wrong, typo → 6 answers, 5 right → 83%.
//   Heatmap: Mon 2025-12-22 … Tue 2026-03-10 = 79 cells; max 4, so Tue level 3, Mon ceil(6/4) = 2.
const NOW = Date.UTC(2026, 2, 10, 3);
const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const sched = (key: string, lastReview: number, due: number) =>
  card(key, { schedule: { due, lastReview, stability: 3, difficulty: 5, reps: 1, lapses: 0 } });
const DECK = [
  ...['n1', 'n2', 'n3'].map((k) => card(k)),
  ...['l1', 'l2'].map((k) => sched(k, Date.UTC(2026, 2, 9, 3), Date.UTC(2026, 2, 12, 3))),
  sched('m1', Date.UTC(2026, 0, 1), Date.UTC(2026, 2, 1)),
  card('x', { archived: true }),
];
const rec = (day: string, outcomes: Outcome[]): DayRecord => ({
  ...{ day, reviews: [], newCards: [] },
  answered: Object.fromEntries(outcomes.map((o, i) => [`k${i}`, o])),
});
const DAYS = [
  rec('2026-03-09', ['right', 'right']),
  rec('2026-03-10', ['right', 'slow', 'wrong', 'typo']),
];
const READY: StatsState = { status: 'ready', days: DAYS, log: [], todayKey: '2026-03-10' };

type Props = Parameters<typeof StatsView>[0];
const props = (state: StatsState | undefined, overrides: Partial<Props> = {}): Props => ({
  ...{ state, cards: DECK, streak: 5, now: NOW, onBack: () => {}, onRetry: () => {} },
  ...overrides,
});
const html = (state: StatsState | undefined) => renderToString(<StatsView {...props(state)} />);
const shown = (markup: string) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
// The visible text of the stat tile labelled `label` (up to the next tile).
// After Your week (M12 10.3), whose tiles also say Accuracy: these tests read the cards below it.
const afterRecap = (markup: string) => markup.slice(markup.indexOf('Weeks run Monday to Sunday'));
const tile = (markup: string, label: string) =>
  shown(
    afterRecap(markup)
      .split(/class="stat-tile[\s"]/)
      .find((part) => shown(part).includes(label)) ?? '',
  );
const imgLabels = (markup: string) =>
  [...markup.matchAll(/<[^>]*role="img"[^>]*>/g)].map(
    (m) => /aria-label="([^"]*)"/.exec(m[0])?.[1],
  );

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
});
afterEach(() => vi.unstubAllEnvs());

describe('StatsView', () => {
  // plan.md:50 "loading → 'Loading…'; error → message + Try again"; plan.md:63 a btn--ghost Back
  it('shows Loading…, the error with Try again, and Back on the stats', () => {
    expect(shown(html(undefined))).toContain('Loading…');
    expect(html(undefined)).toMatch(
      new RegExp(String.raw`<button\b[^>]*>\s*${OPTIONAL_ICON}\s*Back\s*<`),
    ); // code round 1: no dead end
    const error = html({ status: 'error', message: "Couldn't load stats: disk gone" });
    expect(shown(error)).toContain("Couldn't load stats: disk gone");
    expect(error).toMatch(/<button\b[^>]*>\s*Try again\s*<\/button>/);
    expect(html(READY)).toMatch(
      new RegExp(
        String.raw`<button\b[^>]*class="[^"]*\bbtn--ghost\b[^>]*>\s*${OPTIONAL_ICON}\s*Back\s*<`,
      ),
    );
  });

  // plan.md:52–54: Streak "N days"; Accuracy whole percent + "of N answers, last 30 days";
  // Cards New / Learning / Mature with "21+ days" under Mature (definitions plan.md:8–19)
  it('shows the worked deck in the stat tiles', () => {
    const page = html(READY);
    expect(tile(page, 'Streak')).toContain('5 days');
    expect(tile(page, 'Accuracy')).toContain('83%');
    expect(tile(page, 'Accuracy')).toContain('of 6 answers, last 30 days');
    const first = (label: string) => tile(page, label).match(/\d+/)?.[0];
    expect(['New', 'Learning', 'Mature'].map(first)).toEqual(['3', '2', '1']);
    expect(tile(page, 'Mature')).toContain('21+ days');
  });

  // 18.2b code review c1-1: the card counts group thousands, as the Accuracy note's plural() does.
  it('groups thousands in the card counts', () => {
    const many = Array.from({ length: 1903 }, (_, i) => card(`n${i}`));
    const page = renderToString(<StatsView {...props(READY, { cards: many })} />);
    expect(tile(page, 'New')).toMatch(/\b1,903\b/);
  });

  // plan.md:18–19, 53: "—" and "No answers yet" when there are none (no NaN)
  it('shows "—" and "No answers yet" with no answers in 30 days', () => {
    const page = html({ ...READY, days: [] });
    expect(tile(page, 'Accuracy')).toMatch(/—.*No answers yet|No answers yet.*—/);
    expect(page).not.toMatch(/NaN|Infinity/);
  });

  // Gate 1 (accepted recommendation on "Percent rounding"): round, but never show 100% while a
  // wrong answer exists — 199 right of 200 is 99.5%, shown as 99%.
  it('never shows 100% with a wrong answer in the window', () => {
    const outcomes: Outcome[] = [...Array<Outcome>(199).fill('right'), 'wrong'];
    expect(tile(html({ ...READY, days: [rec('2026-03-10', outcomes)] }), 'Accuracy')).toContain(
      '99%',
    );
  });

  // plan.md:55–58: 7 columns, "Today" then short weekdays, each role="img" with aria-label
  // "Mon: 4 reviews due" (the Today column's label wording isn't settled, so only its count)
  it('labels the seven forecast columns for screen readers, Today first', () => {
    const labels = imgLabels(html(READY)).filter((l) => l?.endsWith(' due'));
    expect(labels).toHaveLength(7);
    expect(labels[0]).toMatch(/: 1 reviews? due$/);
    expect(labels.slice(1)).toEqual([
      'Wed: 0 reviews due',
      'Thu: 2 reviews due',
      'Fri: 0 reviews due',
      'Sat: 0 reviews due',
      'Sun: 0 reviews due',
      'Mon: 0 reviews due',
    ]);
    expect(shown(html(READY))).toMatch(/Today.*Wed.*Thu.*Fri.*Sat.*Sun.*Mon/);
  });

  // plan.md:20–25, 60–61: one cell per day with title "YYYY-MM-DD: n answers", level classes
  // heat--0..3, and a role="img" summary "Practised on D of the last N days, A answers"
  it('draws one titled, levelled cell per day and a summary label', () => {
    const page = html(READY);
    expect(page.match(/title="\d{4}-\d{2}-\d{2}: \d+ answers?"/g)).toHaveLength(79);
    const cell = (title: string) => new RegExp(`<[^>]*title="${title}"[^>]*>`).exec(page)?.[0];
    expect(cell('2026-03-10: 4 answers')).toMatch(/\bheat--3\b/);
    expect(cell('2026-03-09: 2 answers')).toMatch(/\bheat--2\b/);
    expect(cell('2026-03-08: 0 answers')).toMatch(/\bheat--0\b/);
    expect(imgLabels(page)).toContainEqual(
      expect.stringMatching(/^Practised on 2 of the last \d+ days, 6 answers$/),
    );
  });
});

describe('Today wiring', () => {
  const ready = (cards: StoredCard[], day?: DayRecord): TodayState => ({
    status: 'ready',
    day,
    cards,
    streak: 3,
  });
  const today = (state: TodayState) =>
    renderToString(
      <TodayView
        state={state}
        onStart={() => {}}
        onImport={() => {}}
        onRetry={() => {}}
        onStats={() => {}}
        backupDue={false}
        onBackup={() => {}}
        onSettings={() => {}}
      />,
    );
  const statsButton = new RegExp(
    // M7 T1.3: Stats is a shortcut (under the rows), its icon in a span of its own.
    String.raw`<button\b[^>]*class="[^"]*\bbtn--shortcut\b[^"]*"[^>]*>\s*(<span\b[^>]*>\s*)?${OPTIONAL_ICON}\s*(</span>\s*)?Stats\s*</button>`,
    'g',
  );

  // plan.md:71–72 a "Stats" button (btn--secondary) beside "Import cards", only with an active card
  it.each([
    [
      'a checklist in progress',
      ready([card('a')], { ...rec('2026-03-10', []), reviews: ['a'] }),
      1,
    ],
    ['nothing due today', ready([card('a')]), 1],
    ['no cards', ready([]), 0],
    ['only archived cards', ready([card('x', { archived: true })]), 0],
  ])('with %s shows the expected number of Stats buttons', (_, state, count) => {
    expect(today(state).match(statsButton)?.length ?? 0).toBe(count);
  });

  // plan.md:69–71: screenFor returns { name: 'stats' } with the ready state's cards and streak; a
  // stats mode without a ready state falls back to the checklist
  it.each([
    ['ready', ready(DECK), { name: 'stats', cards: DECK, streak: 3 }],
    ['loading', undefined, { name: 'today' }],
    ['error', { status: 'error', message: 'x' } as const, { name: 'today' }],
  ])('routes a stats mode while %s', (_, state, want) => {
    expect(screenFor({ screen: 'stats' }, state)).toMatchObject(want);
  });
});
