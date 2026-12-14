import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse, decls } from '../design/testReading';
import { localDayKey } from '../schedule/day';
import type { Outcome } from '../schedule/scheduler';
import * as stage from '../schedule/stage';
import { getDb } from '../storage/connection';
import type { ReviewEntry, StoredCard } from '../storage/db';
import { elements, shown } from '../today/fixtures';
import { recordAnswer } from '../today/todayActions';
import * as stats from './stats';
import { loadStats, type StatsState } from './statsActions';
import { StatsView } from './StatsScreen';

// Acceptance, plan.md step 1 (D1–D3). request.md: "Stats adds a "Words learnt" card: learnt count
// at the end of each of the last 30 days, from reviewLog `due`"; C3 "count only log keys of cards
// that are active now … the chart's last point equals cardStates(cards).mature"; C7 "learnt = ≥ 21
// days"; "Entries without it [due] count as not learnt". New exports are read through the module
// object so a missing one fails its own test.
type Point = { day: string; learnt: number };
const api = stats as unknown as {
  learntByDay: (log: ReviewEntry[], cards: StoredCard[], todayKey: string) => Point[];
  LEARNT_POINTS: number;
};
const learntGap = (from: number, due: number) =>
  (stage as unknown as { learntGap: (f: number, d: number) => boolean }).learntGap(from, due);

const DAY = 86_400_000;
const TODAY = '2026-12-14';
const FIRST = '2026-11-14'; // D1: "the end of the day 30 days ago … today"
const card = (key: string, archived = false): StoredCard => ({
  ...{ key, front: key, back: key, tags: [] },
  ...{ archived, createdAt: 1 },
});
const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
/** A log entry dated `day`, answered at `at`, whose gap is `gapDays` (no due when undefined). */
const entry = (key: string, day: string, gapDays?: number, at = noon(day)): ReviewEntry => ({
  ...{ cardKey: key, day, at, outcome: 'right' },
  ...(gapDays === undefined ? {} : { due: at + gapDays * DAY }),
});
const points = (log: ReviewEntry[], cards = [card('a')]) => api.learntByDay(log, cards, TODAY);
const on = (ps: Point[], day: string) => ps.find((p) => p.day === day)?.learnt;
/** learnt per point, oldest first */
const series = (log: ReviewEntry[], cards?: StoredCard[]) =>
  points(log, cards).map((p) => p.learnt);
/** `zeros` points of 0, then `ones` points of 1 */
const run = (zeros: number, ones: number) => [
  ...Array<number>(zeros).fill(0),
  ...Array<number>(ones).fill(1),
];

describe('learntGap (D1: one threshold, MATURE_DAYS = 21)', () => {
  it('counts a gap of exactly 21 days and not 1 ms short of it', () => {
    expect(learntGap(1_000, 1_000 + 21 * DAY)).toBe(true);
    expect(learntGap(1_000, 1_000 + 21 * DAY - 1)).toBe(false);
  });
});

describe('learntByDay (D1)', () => {
  it('has 31 points, one a day from 30 days ago to today, all 0 with an empty log', () => {
    expect(api.LEARNT_POINTS).toBe(31);
    const ps = points([]);
    expect(ps).toHaveLength(31);
    expect(ps[0]).toEqual({ day: FIRST, learnt: 0 });
    expect(ps[30]).toEqual({ day: TODAY, learnt: 0 });
    expect(ps.map((p) => p.day)).toContain('2026-11-30'); // month boundary walked day by day
  });

  // D1: learnt from the day its entry's gap reaches 21 days, 0 before (leading zeros)
  it('counts a key from the day its gap reaches 21 days', () => {
    const ps = points([entry('a', '2026-11-20', 10), entry('a', '2026-12-01', 25)]);
    expect(on(ps, '2026-11-30')).toBe(0);
    expect(on(ps, '2026-12-01')).toBe(1);
    expect(ps.map((p) => p.learnt)).toEqual(run(17, 14));
  });

  it('drops a key on the day a later, shorter entry replaces it', () => {
    const log = [entry('a', '2026-11-20', 25), entry('a', '2026-12-05', 2)];
    expect(series(log)).toEqual([...run(6, 15), ...run(10, 0)]);
  });

  it('counts an entry from before the window from the first point on', () => {
    expect(series([entry('a', '2026-10-01', 40)])).toEqual(run(0, 31));
  });

  // request.md "Entries without it count as not learnt"
  it('never counts an entry without due, and one replaces a learnt entry', () => {
    expect(series([entry('a', '2026-11-20')])).toEqual(run(31, 0));
    const log = [entry('a', '2026-11-20', 25), entry('a', '2026-12-01')];
    expect(series(log)).toEqual([...run(6, 11), ...run(14, 0)]);
  });

  // C3: only keys of cards active now (archived and unknown keys left out)
  it('counts only keys of cards that are active now', () => {
    const log = ['a', 'b', 'c'].map((key) => entry(key, '2026-11-20', 25));
    expect(points(log, [card('a'), card('b', true)]).at(-1)?.learnt).toBe(1);
  });

  // D1: "entries dated after today never count"
  it('ignores an entry dated after today', () => {
    expect(series([entry('a', '2026-12-15', 25)])).toEqual(run(31, 0));
    const log = [entry('a', '2026-11-20', 25), entry('a', '2026-12-15', 1)];
    expect(on(points(log), TODAY)).toBe(1);
  });

  // D1 (r1 A3): a round left open past midnight is logged under yesterday with a later `at`; the
  // entry with the largest `at` wins, not the one with the latest day
  it('takes the newest answer by `at` when a stale tab logs under yesterday', () => {
    const fresh = entry('a', '2026-12-11', 25, Date.parse('2026-12-11T00:10:00Z'));
    const stale = entry('a', '2026-12-10', 2, Date.parse('2026-12-11T00:30:00Z'));
    const ps = points([entry('a', '2026-11-20', 25), fresh, stale]);
    expect(on(ps, '2026-12-09')).toBe(1);
    expect(['2026-12-10', '2026-12-11', TODAY].map((d) => on(ps, d))).toEqual([0, 0, 0]);
  });
});

const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

describe('through the database (D2, C3)', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(async () => {
    await closeShared();
    vi.unstubAllGlobals();
  });

  // D2: "loadStats also reads getAll('reviewLog')"
  it('loadStats returns the review log', async () => {
    const db = await getDb();
    const log = [entry('a', '2026-12-01', 3), entry('b', '2026-12-02')];
    for (const e of log) await db.add('reviewLog', e);
    expect(await loadStats(noon(TODAY))).toMatchObject({ status: 'ready', log });
  });

  /** Answers `key` at `now` through recordAnswer, with a day record holding it; returns its schedule. */
  const answer = async (key: string, outcome: Outcome, now: number) => {
    const db = await getDb();
    const day = localDayKey(now);
    const old = await db.get('days', day);
    const reviews = [...(old?.reviews ?? []), key];
    await db.put('days', { day, newCards: [], answered: {}, ...old, reviews });
    expect(await recordAnswer(day, key, outcome, now)).toMatchObject({ ok: true });
    const schedule = (await db.get('cards', key))?.schedule;
    if (!schedule) throw new Error(`no schedule saved for ${key}`);
    return schedule;
  };
  /** Answers right at each due date until the gap reaches 21 days. */
  const pushPast21 = async (key: string, start: number) => {
    let now = start;
    for (let i = 0; i < 20; i++) {
      const s = await answer(key, 'right', now);
      if (s.due - s.lastReview >= 21 * DAY) return { now, due: s.due };
      now = s.due;
    }
    throw new Error(`${key} never reached 21 days`);
  };

  // C3 (r1 C1): the chart's last point equals cardStates(cards).learnt (the Mature tile) and a
  // literal: one card pushed past 21 days, one pushed past then lapsed
  it("the last point equals the Cards card's learnt count", async () => {
    const db = await getDb();
    for (const key of ['a', 'b']) await db.put('cards', card(key));
    const a = await pushPast21('a', Date.UTC(2026, 8, 1, 3));
    const b = await pushPast21('b', a.now + DAY);
    await answer('b', 'wrong', b.due);
    const state = await loadStats(b.due);
    if (state.status !== 'ready') throw new Error(state.message);
    const cards = await db.getAll('cards');
    const { log } = state as unknown as { log: ReviewEntry[] };
    const last = api.learntByDay(log, cards, localDayKey(b.due)).at(-1);
    expect(last?.learnt).toBe(1);
    expect(last?.learnt).toBe(stats.cardStates(cards).learnt);
  });
});

// D3: the Stats card
const view = (log: ReviewEntry[]) => {
  const state = { status: 'ready', todayKey: TODAY, days: [], log } as StatsState;
  const props = { cards: [card('a')], streak: 0, now: noon(TODAY) };
  return renderToString(
    <StatsView {...props} state={state} onBack={() => {}} onRetry={() => {}} />,
  );
};
const learntCard = (page: string) =>
  elements(page, 'stats-card').find((s) => /<h3[^>]*>\s*Words learnt\s*<\/h3>/.test(s)) ?? '';
const chart = (page: string) => elements(page, 'learnt-chart')[0] ?? '';
const shares = (ol: string) => [...ol.matchAll(/--share:\s*([\d.]+)/g)].map((m) => Number(m[1]));
/** The outer HTML of every aria-hidden="true" element, balanced on its tag name. */
const hidden = (markup: string) =>
  [...markup.matchAll(/<(\w+)\b[^>]*aria-hidden="true"[^>]*>/g)].map((m) => {
    const re = new RegExp(`<${m[1]}\\b[^>]*>|</${m[1]}>`, 'g');
    re.lastIndex = m.index + m[0].length;
    let depth = 1;
    let end = re.lastIndex;
    for (let t = re.exec(markup); t && depth > 0; t = re.exec(markup)) {
      depth += t[0].startsWith('</') ? -1 : 1;
      end = re.lastIndex;
    }
    return markup.slice(m.index, end);
  });
const GROWING = [entry('a', '2026-12-01', 25)];
const FLAT = [entry('a', '2026-10-01', 40)];
// Gate 1 answer 1: learnt before the window, dropped by a shorter gap on 12-05, so 1 falls to 0
const FALLING = [...FLAT, entry('a', '2026-12-05', 5)];
const EMPTY_NOTE = 'A word counts as learnt once its gap reaches 21 days, so this starts flat.';

describe('Stats "Words learnt" card (D3)', () => {
  it('sits after Cards and before Next 7 days', () => {
    const page = view(GROWING);
    const at = page.indexOf('Words learnt</h3>');
    expect(at).toBeGreaterThan(page.indexOf('Cards</h3>'));
    expect(at).toBeLessThan(page.indexOf('Next 7 days</h3>'));
  });

  // Changed at implement: ARIA in HTML doesn't allow role="img" on an <ol> (Preact's types refuse
  // it), so the chart is a div[role=img] of 31 bar spans.
  it('is a div.learnt-chart role=img of 31 bars, scaled by --share to the highest', () => {
    const ol = chart(learntCard(view(GROWING)));
    expect(ol).toMatch(/^<div\b[^>]*\brole="img"/);
    expect(ol.match(/class="learnt-chart__bar"/g)).toHaveLength(31);
    expect(shares(ol)).toEqual(run(17, 14));
  });

  it.each([
    [GROWING, 'Words learnt over the last 30 days: from 0 to 1', '+1 in 30 days'],
    [FLAT, 'Words learnt over the last 30 days: from 1 to 1', 'No change in 30 days'],
    [FALLING, 'Words learnt over the last 30 days: from 1 to 0', '\u22121 in 30 days'],
  ])('labels the chart and notes the change', (log, label, note) => {
    const card = learntCard(view(log));
    expect(chart(card)).toContain(`aria-label="${label}"`);
    expect(shown(card)).toContain(note);
    expect(shown(card)).not.toMatch(/21 days/); // the empty note is for an empty chart only
  });

  // Gate 1 answer 1: a fall reads "−N" (U+2212), not "No change"
  it('notes a fall as a minus, not as no change', () => {
    const text = shown(learntCard(view(FALLING)));
    expect(text).not.toContain('No change');
    expect(text).not.toContain('-1 in 30 days'); // hyphen-minus is the wrong sign
  });

  // D3 empty; C7 "the chart starts flat for the first ~2–3 weeks"
  it('says "none yet" and explains 21 days when no word is learnt', () => {
    const card = learntCard(view([entry('a', '2026-12-01', 5)]));
    expect(chart(card)).toContain('aria-label="Words learnt over the last 30 days: none yet"');
    expect(shares(chart(card))).toEqual(run(31, 0));
    expect(shown(card)).toMatch(/21 days/);
  });

  // Gate 1 answers 2 and 4: the empty card shows only the 21-days note, in these words
  it('shows only the 21-days note on an empty chart, word for word', () => {
    const text = shown(learntCard(view([entry('a', '2026-12-01', 5)])));
    expect(text).toContain(EMPTY_NOTE);
    expect(text).not.toMatch(/No change|in 30 days/);
  });

  it('labels the axis "30 days ago" and "Today", hidden from VoiceOver', () => {
    const card = learntCard(view(GROWING));
    const text = shown(hidden(card).join(' '));
    expect(text).toContain('30 days ago');
    expect(text).toContain('Today');
    expect(text.indexOf('30 days ago')).toBeLessThan(text.indexOf('Today')); // left, then right
  });
});

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const APP = parse(
  readFileSync(new URL('../app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
);
const chartDecls = () => decls(APP, (s) => s.includes('learnt-chart'));

describe('Words learnt chart CSS (D3)', () => {
  it('draws success-coloured bars whose height comes from --share', () => {
    expect(chartDecls().some(([, v]) => v.includes('--color-success'))).toBe(true);
    expect(chartDecls().some(([p, v]) => p === 'height' && v.includes('var(--share)'))).toBe(true);
  });

  // D3 "Static: no animation, so Reduce Motion needs nothing"
  it('does not animate', () => {
    expect(chartDecls().length).toBeGreaterThan(0);
    expect(chartDecls().filter(([p]) => /^(animation|transition)/.test(p))).toEqual([]);
  });
});
