import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { renderToString } from 'preact-render-to-string';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse, splitReducedMotion } from '../design/testReading';
import type { Outcome } from '../schedule/scheduler';
import { localDayKey } from '../schedule/day';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, shown, stylesheets } from './fixtures';
import { RoundDone, RoundView, submitAnswer } from './Round';
import type { Session } from './session';
import type { Rise } from './todayActions';

// Acceptance, plan.md Step 2 (round result screen). request.md:137-139 "ROUND N DONE", "10 / 10
// right first time", tiles "10 right in a row" (coral), "2 new words met" (teal) and "3 words
// levelled up" (level purple), then "Back to Today" (coral); request.md:140-141 the tile replaces
// the levelled-up box, "no count shown twice"; request.md:143-144 pop transform/opacity only, off
// with Reduce Motion; request.md:145-146 the safety test. Props not yet on RoundDone (title,
// outcomes, newWords) are spread as in round-moments.acceptance; `newWords` is an assumed name.
const NOW = Date.UTC(2026, 2, 10, 9);
afterEach(() => vi.useRealTimers());
type Extra = { title?: string; outcomes?: Outcome[]; newWords?: number; rises?: Rise[] };
const render = (cards: number, missed: number, extra: Extra = {}) => {
  vi.useFakeTimers({ now: NOW });
  return renderToString(
    <RoundDone
      {...{ cards, missed, startedAt: NOW - 60_000, onExit: () => {} }}
      {...(extra as object)}
    />,
  );
};
const heading = (page: string) => shown(page.match(/<h2\b[^>]*>[\s\S]*?<\/h2>/)?.[0] ?? '');
const tiles = (page: string) =>
  [...(elements(page, 'round-wins')[0] ?? '').matchAll(/<li\b[^>]*>[\s\S]*?<\/li>/g)].map(
    ([li]) => li,
  );
const rises = (n: number): Rise[] =>
  Array.from({ length: n }, (_, i) => ({ word: `w${i}`, from: 1, to: 2 }) as Rise);
const TEN_RIGHT = Array<Outcome>(10).fill('right');

describe('the score: "R / N right first time" (request.md:138)', () => {
  it.each([
    [10, 0, '10 / 10'],
    [6, 1, '5 / 6'],
    [3, 3, '0 / 3'],
  ])('%i cards, %i missed → "%s"', (cards, missed, score) => {
    const page = render(cards, missed);
    expect(elements(page, 'round-result__score').map(shown)).toEqual([score]);
    expect(shown(page)).toContain(`${score} right first time`);
  });

  it('replaces the old "%" summary', () => {
    expect(shown(render(6, 1))).not.toMatch(/\d+%/);
  });
});

describe('the heading: "ROUND N DONE" (request.md:137)', () => {
  it('a round of the day named "Round 2" reads "Round 2 done"', () => {
    expect(heading(render(6, 1, { title: 'Round 2' }))).toMatch(/^round 2 done$/i);
  });

  it('a round without a name (extra, practice) reads "Round done"', () => {
    expect(heading(render(6, 1))).toMatch(/^round done$/i);
  });

  it('RoundView passes its title through to Round done', () => {
    vi.useFakeTimers({ now: NOW });
    const view = {
      ...{ session: { pending: [], missed: 0 }, dayKey: '2026-03-10', pool: [], game: 'choice' },
      ...{ total: 2, started: { at: NOW, cards: 2 }, step: { revealed: false }, title: 'Round 3' },
      ...{
        onReveal() {},
        onPick() {},
        onSubmit() {},
        onPlace() {},
        onRemove() {},
        onCheck() {},
        onAnswer() {},
        onGrade() {},
        onExit() {},
      },
    };
    const page = renderToString(<RoundView {...(view as Parameters<typeof RoundView>[0])} />);
    expect(heading(page)).toMatch(/^round 3 done$/i);
  });
});

describe('the tiles (request.md:138-141)', () => {
  const full = () => render(10, 0, { outcomes: TEN_RIGHT, newWords: 2, rises: rises(3) });

  it('"10 right in a row", "2 new words met", "3 words levelled up", in that order', () => {
    expect(tiles(full()).map(shown)).toEqual([
      '10 right in a row',
      '2 new words met',
      '3 words levelled up',
    ]);
  });

  it('the levelled-up count is shown once, not again in the box', () => {
    expect(shown(full()).match(/levelled up/g)).toHaveLength(1);
  });

  it('the score and every tile pop', () => {
    const page = full();
    expect(elements(page, 'round-result__score')[0]).toMatch(/class="[^"]*\bmotion-pop\b/);
    for (const tile of tiles(page)) expect(tile).toMatch(/class="[^"]*\bmotion-pop\b/);
  });

  it('then "Back to Today", the one button', () => {
    const page = full();
    expect(page.match(/<button\b/g)).toHaveLength(1);
    expect(shown(elements(page, 'round-actions')[0] ?? '')).toMatch(/^Back to today$/i);
  });

  // Coral is --color-primary, teal --color-secondary, level purple --color-level-build.
  it('the tiles use coral, teal and level purple', () => {
    const css = splitReducedMotion(stylesheets()).outside;
    const body = parse(css)
      .filter((r) => r.selectors.some((s) => s.includes('round-wins')))
      .map((r) => r.body)
      .join(';');
    for (const role of ['primary', 'secondary', 'level-build']) {
      expect(body).toContain(`var(--color-${role})`);
    }
  });
});

describe('a played round: its own run, and nothing stored changes (request.md:143, 145-146)', () => {
  const TODAY = localDayKey(NOW);
  const card = (key: string): StoredCard => ({
    ...{ key, front: `front ${key}`, back: `back ${key}`, tags: [], archived: false },
    createdAt: 1,
  });
  const CARDS = ['A', 'B', 'C', 'D'].map(card);
  const DAY: DayRecord = { day: TODAY, reviews: ['A', 'B', 'C', 'D'], newCards: [], answered: {} };
  // A is missed, then re-asked (and right) between C and D: a re-ask isn't a first answer, so the
  // run is B, C, D = 3, not 4.
  const ANSWERS = [
    ['A', 'wrong'],
    ['B', 'right'],
    ['C', 'right'],
    ['A', 'right'],
    ['D', 'right'],
  ] as const;

  const play = async (showResult: boolean) => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('localStorage', undefined);
    const db = await getDb();
    for (const c of CARDS) await db.put('cards', c);
    await db.put('days', DAY);
    let session: Session = { pending: CARDS.map((c) => ({ card: c, reask: false })), missed: 0 };
    const outcomes: Outcome[] = [];
    for (const [key, outcome] of ANSWERS) {
      const result = await submitAnswer(session, outcome, TODAY, NOW, undefined, key);
      expect(result.error).toBeUndefined();
      session = result.session;
      if ((result as { recorded?: boolean }).recorded) outcomes.push(outcome);
    }
    expect(session.pending).toEqual([]);
    const page = showResult ? render(4, session.missed, { outcomes }) : '';
    vi.useRealTimers(); // fake-indexeddb needs real timers for the reads below
    const stored = {
      ...{ cards: await db.getAll('cards'), log: await db.getAll('reviewLog') },
      days: await db.getAll('days'),
    };
    const raw = unwrap(db);
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
    vi.unstubAllGlobals();
    return { outcomes, page, stored };
  };

  it('records the first answers only, and shows "3 / 4" and "3 right in a row"', async () => {
    const { outcomes, page } = await play(true);
    expect(outcomes).toEqual(['wrong', 'right', 'right', 'right']);
    expect(elements(page, 'round-result__score').map(shown)).toEqual(['3 / 4']);
    expect(tiles(page).map(shown)).toContain('3 right in a row');
  });

  it('leaves cards, log and days as the same answers saved without it', async () => {
    const shownRun = await play(true);
    const plain = await play(false);
    expect(shownRun.stored.log).toHaveLength(4);
    expect(shownRun.stored).toEqual(plain.stored);
  });
});
