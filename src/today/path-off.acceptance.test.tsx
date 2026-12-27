import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord } from '../storage/db';
import { deck, elements, keys, props, ready, rowLeads, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md T1.5a-2 Step 2 "Path off" and its "Acceptance" paragraph. Request: Gate 1
// answer "go with your recommendations, remove the path" (request.md:104-105, Q-A: remove); design
// note "No river stops" (request.md:86). Rounds stay as plain rows in ul.round-list (plan Goal).

// 20 reviews make two rounds of the day (M14 14.3a-2: Recognise 15, and Sort 5 holding k0).
const CARDS = deck(20);
const OPEN = ready(CARDS, ['k0']);
const COMPLETE = ready(CARDS, keys(20));
// Queue k0 k1 done; one Keep going round (k2 k3, new) open.
const EXTRA_DAY: DayRecord = {
  ...{ day: '2026-03-10', reviews: ['k0', 'k1'], newCards: [], extraRounds: [['k2', 'k3']] },
  answered: { k0: 'right', k1: 'right' },
};
const EXTRA_OPEN: TodayState = { status: 'ready', day: EXTRA_DAY, cards: deck(4), streak: 3 };
const NOTHING_DUE: TodayState = {
  ...{ status: 'ready', day: { day: '2026-03-10', reviews: [], newCards: [], answered: {} } },
  ...{ cards: deck(6), streak: 0 },
};

const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const labels = (markup: string) => [...markup.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]);
const ROW_ACTION = /^(Start|Continue) /;

const DAYS: [string, TodayState][] = [
  ['open', OPEN],
  ['complete', COMPLETE],
  ['extra round open', EXTRA_OPEN],
  ['nothing due', NOTHING_DUE],
];

// plan.md Acceptance: "Today's markup on open, complete, extra-round and nothing-due days has none of
// path-stop, round-row--right, round-row__link, round-row__arc, journey-title, Open your journey".
// plan.md Step 2: stopRow (its "Stop N · ..." meta), PathLink, NowArc and the heading go.
describe('no path on Today (plan Step 2)', () => {
  it.each(DAYS)('%s day: none of the path classes, the flag or the heading', (_, state) => {
    const page = html(state);
    for (const gone of [
      'path-stop',
      'round-row--right',
      'round-row__link',
      'round-row__arc',
      'journey-title',
      'Open your journey',
    ]) {
      expect(page, gone).not.toContain(gone);
    }
    expect(shown(page)).not.toMatch(/\bStop \d+\b/);
  });
});

// plan.md Goal: "Rounds stay as plain rows in ul.round-list"; Step 2: "TodayBody renders <ul
// class="round-list"> of roundRows directly (no heading); the nothing-due branch renders no list".
describe('rows stay, plain, in one list (plan Step 2)', () => {
  it.each([
    ['open', OPEN, ['Start Recognise', 'Continue Sort']],
    ['extra round open', EXTRA_OPEN, ['Start More new words']],
  ])('%s day: the rows’ buttons, in order, inside ul.round-list (guard)', (_, state, want) => {
    const [list] = elements(html(state), 'round-list');
    expect(list).toMatch(/^<ul\b/);
    expect(rowLeads(list).filter((l) => ROW_ACTION.test(l))).toEqual(want);
  });

  // Level practice LP1b: each list also holds grey Build, Recall and Master rows (these cards have
  // no schedule), plain round rows too: 2 + 3.
  it.each([
    ['open', OPEN, 5],
    ['complete', COMPLETE, 5],
    ['extra round open', EXTRA_OPEN, 5],
  ])('%s day: the list holds only round rows', (_, state, rows) => {
    const [list] = elements(html(state), 'round-list');
    const items = [...list.matchAll(/<li\b[^>]*class="([^"]*)"/g)].map((m) => m[1].split(' '));
    expect(items).toHaveLength(rows);
    for (const cls of items) expect(cls).toContain('round-row');
    expect(labels(list).filter((l) => !ROW_ACTION.test(l))).toEqual([]);
  });

  // Level practice LP1b: then the grey level rows, and nothing after them.
  it('complete day: the rows read Recognise, Sort, each done, then the grey levels', () => {
    const [list] = elements(html(COMPLETE), 'round-list');
    expect(elements(list, 'round-row--done')).toHaveLength(2);
    // Level practice LP2 changed (G13, G14): each done row reads "Done · R of T right" in its
    // games' place (seen, then heard), not a button (these cards have no words to practise).
    expect(shown(list)).toMatch(
      /^✓ Recognise — Done · [^—]* right done, [^—]* right ✓ Sort — Done · [^—]* right done, [^—]* right 3 Build — No words here yet 4 Recall — No words here yet 5 Master — No words here yet$/,
    );
  });

  it('nothing-due day: no round list', () => {
    expect(html(NOTHING_DUE)).not.toContain('round-list');
  });
});
