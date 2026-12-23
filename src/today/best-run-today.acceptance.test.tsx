import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decls, parse } from '../design/testReading';
import type { Outcome } from '../schedule/scheduler';
import { loadStats } from '../stats/statsActions';
import { StatsView } from '../stats/StatsScreen';
import { getDb } from '../storage/connection';
import { openRippleDb, type StoredCard } from '../storage/db';
import { elements, props, shown, stylesheets } from './fixtures';
import { loadToday, recordAnswer, type TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 1 "Best run so far on Today". request.md:141-142 (milestone step 2.3):
// "Best run: the longest run of right first answers today ... in order ... shown as "Best run so
// far: N" on Today's round card and in Today so far"; request.md:145-146 safety test (A3);
// request.md:158 design tile "6 best run" (coral). Seams and class names from plan.md Step 1.
const NOW = new Date(2026, 2, 10, 12).getTime();
const DAY_MS = 86_400_000;
const KEYS = ['k0', 'k1', 'k2', 'k3'];
// Four reviews due yesterday, so today's queue holds all four.
const card = (key: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  schedule: { due: NOW - DAY_MS, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 },
});

/** Seeds the deck, opens today, answers `order` (KEYS by default) through recordAnswer, then
 * reloads Today. */
const play = async (outcomes: Outcome[], order = KEYS) => {
  const db = await getDb();
  for (const key of KEYS) await db.put('cards', card(key));
  const first = await loadToday(NOW);
  expect(first.status).toBe('ready');
  const dayKey = (first as Extract<TodayState, { status: 'ready' }>).day!.day;
  for (const [i, outcome] of outcomes.entries()) {
    expect((await recordAnswer(dayKey, order[i], outcome, NOW + (i + 1) * 1000)).ok).toBe(true);
  }
  return loadToday(NOW + 10_000);
};
const renderToday = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const jobCard = (markup: string) => elements(markup, 'today-job')[0] ?? '';
const soFarTiles = (markup: string) =>
  elements(elements(markup, 'today-so-far')[0] ?? '', 'stat-tile');
const stored = async () => {
  const db = await openRippleDb();
  const [cards, log, days] = await Promise.all([
    db.getAll('cards'),
    db.getAll('reviewLog'),
    db.getAll('days'),
  ]);
  db.close();
  return { cards, log, days };
};
const statsMarkup = async (state: TodayState) => {
  const ready = state as Extract<TodayState, { status: 'ready' }>;
  const stats = await loadStats(NOW + 10_000);
  const markup = renderToString(
    <StatsView
      {...{ state: stats, cards: ready.cards, streak: ready.streak, now: NOW + 10_000 }}
      {...{ onBack: () => {}, onRetry: () => {} }}
    />,
  );
  return { stats, markup };
};

// Right, wrong, right, typo: typo counts as right (countsRight), so the runs are 1 then 2.
const MIXED: Outcome[] = ['right', 'wrong', 'right', 'typo'];

describe('best run so far on Today (plan Step 1)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW + 10_000);
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('localStorage', undefined); // default settings, whatever the host stores
  });
  afterEach(async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // request.md:142 "shown as "Best run so far: N" on Today's round card"; request.md:141 "the
  // longest run of right first answers today ... in order" (answered through IndexedDB: 1, then 2)
  it('shows "Best run so far: 2" on Today\'s job card', async () => {
    const pill = elements(jobCard(renderToday(await play(MIXED))), 'today-job__run');
    expect(pill).toHaveLength(1);
    expect(pill[0]).toMatch(/^<p\b/);
    expect(shown(pill[0])).toBe('Best run so far: 2');
  });

  // Code review r1: the run follows answer order through IndexedDB, not key order. k0 right, k3
  // wrong, k1 right, k2 right is a run of 2 (k1, k2); read in key order it would be 3.
  it('reads the answers in the order given, not by key', async () => {
    const state = await play(['right', 'wrong', 'right', 'right'], ['k0', 'k3', 'k1', 'k2']);
    expect(shown(elements(jobCard(renderToday(state)), 'today-job__run')[0])).toBe(
      'Best run so far: 2',
    );
  });

  // request.md:142 "and in Today so far"; request.md:158 design tile "6 best run"
  it('shows a "2 best run" tile in Today so far', async () => {
    const tiles = soFarTiles(renderToday(await play(MIXED)));
    const run = tiles.filter((tile) => shown(tile) === '2 best run');
    expect(run).toHaveLength(1);
    expect(run[0]).toMatch(/^<li\b[^>]*class="[^"]*\bstat-tile--run\b/);
  });

  // request.md:141 a run is of right first answers: none right → nothing to show (plan: N > 0)
  it('shows no pill when no first answer was right', async () => {
    const markup = renderToday(await play(['wrong', 'wrong', 'wrong', 'wrong']));
    expect(elements(markup, 'today-job__run')).toHaveLength(0);
    expect(soFarTiles(markup).map(shown)).toContain('0 best run');
  });

  // request.md:158 the best-run tile is coral (Today's role colour, --color-primary)
  it('colours the best-run tile value with --color-primary', () => {
    const colours = decls(parse(stylesheets()), (s) => s.includes('.stat-tile--run'))
      .filter(([property]) => property === 'color')
      .map(([, value]) => value);
    expect(colours).toContain('var(--color-primary)');
  });

  // request.md:145-146 safety test: the same answers with best run shown leave identical stored
  // cards, log and days, and identical Stats output
  it('leaves stored data and Stats unchanged when best run is shown', async () => {
    const state = await play(MIXED);
    const before = await stored();
    const statsBefore = await statsMarkup(state);
    expect(shown(jobCard(renderToday(state)))).toContain('Best run so far: 2');
    await loadToday(NOW + 20_000);
    expect(await stored()).toEqual(before);
    const statsAfter = await statsMarkup(state);
    expect(statsAfter).toEqual(statsBefore);
    // Literal numbers: four cards, four log entries in answer order, one day record.
    expect(before.cards).toHaveLength(4);
    expect(before.log.map((entry) => entry.outcome)).toEqual(MIXED);
    expect(before.days).toHaveLength(1);
    expect(statsAfter.stats.status === 'ready' && statsAfter.stats.log).toHaveLength(4);
  });
});
