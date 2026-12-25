import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Sources: plan.md Step 1 lines 13-15 (show the last day inert while it reloads; div.today-body
// wrapper with inert + aria-busy="true" only while reloading; hidden "Today" h2 first, outside the
// wrapper; backupDue from the day on screen) and request.md line 99 ("no Loading flash").
// Assumed API: TodayView gains `previous?: ReadyState`, shown only while `state` is undefined.
// Fixtures are local: TodayScreen.test.tsx exports none, and importing it would re-run its tests.
type ReadyState = Extract<TodayState, { status: 'ready' }>;

const KEYS = 'a b c d e f g h i j k l m n o p q r s t'.split(' '); // 20 cards → Recognise, Sort
const stored: StoredCard[] = KEYS.map((key) => ({
  ...{ key, front: key, back: `${key}-back`, tags: [], archived: false, createdAt: 1 },
}));
const previous: ReadyState = {
  status: 'ready',
  day: { day: '2026-03-10', reviews: KEYS, newCards: [], answered: {} },
  cards: stored,
  streak: 0,
};

type Props = Parameters<typeof TodayView>[0] & { previous?: ReadyState };
const render = (overrides: Partial<Props>) => {
  const props: Props = {
    state: undefined,
    onStart: () => {},
    onImport: () => {},
    onStats: () => {},
    backupDue: false,
    onBackup: () => {},
    onSettings: () => {},
    onRetry: () => {},
    ...overrides,
  };
  return renderToString(<TodayView {...props} />);
};

const WRAPPER_OPEN = /<div\b[^>]*class="today-body"[^>]*>/;
// The wrapper's opening tag and full inner markup, found by counting nested divs.
const wrapper = (markup: string): { tag: string; start: number; inner: string } | undefined => {
  const open = WRAPPER_OPEN.exec(markup);
  if (!open) return undefined;
  const from = open.index + open[0].length;
  const tags = /<div\b[^>]*>|<\/div>/g;
  tags.lastIndex = from;
  let depth = 1;
  for (let m = tags.exec(markup); m; m = tags.exec(markup)) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) return { tag: open[0], start: open.index, inner: markup.slice(from, m.index) };
  }
  throw new Error('div.today-body is never closed');
};
const count = (markup: string, pattern: RegExp) => markup.match(pattern)?.length ?? 0;
// M14 14.3b-3: an open round's row is one button (Recognise's and Sort's here).
const START = /<button\b[^>]*class="round-row__button[\s"]/g;
const INERT = /\sinert(?:=""|="true")?(?=[\s>])/;
const BUSY = /\saria-busy="true"/;
const HIDDEN_TODAY = /^<h1 class="visually-hidden"[^>]*>\s*Today\s*<\/h1>/;

describe('TodayView reloading with the previous day (plan Step 1)', () => {
  const page = render({ previous });
  const body = wrapper(page);

  it('renders the round list inside div.today-body carrying inert and aria-busy="true"', () => {
    expect(body).toBeDefined();
    expect(body?.tag).toMatch(INERT);
    expect(body?.tag).toMatch(BUSY);
    const text = (body?.inner ?? '').replace(/<[^>]+>/g, '');
    expect(text.match(/(?:Recognise|Sort) —/g)).toHaveLength(2); // M14 14.3a-2: rows by level
  });

  it('puts every Start button inside the inert wrapper', () => {
    expect(count(page, START)).toBe(2);
    expect(count(body?.inner ?? '', START)).toBe(2);
  });

  it('shows no "Loading…" in the first render (request.md:99)', () => {
    expect(page).not.toContain('Loading…');
  });

  it('keeps the hidden "Today" h1 first and outside the wrapper', () => {
    expect(page).toMatch(HIDDEN_TODAY);
    // The rows' hidden dash is visually-hidden too; what must stay outside is the Today heading.
    expect(body?.inner ?? '').not.toMatch(/<h1 class="visually-hidden"/);
  });

  // plan line 13: "backupDue is computed from the day on screen" so the card doesn't pop in late
  it('renders the backup reminder inside the wrapper when backupDue is passed', () => {
    const inner = wrapper(render({ previous, backupDue: true }))?.inner ?? '';
    expect(inner).toMatch(/role="note"[^>]*>[\s\S]*Back up now/);
  });
});

describe('TodayView with a ready state (plan Step 1)', () => {
  it('wraps the day in div.today-body without inert or aria-busy', () => {
    const page = render({ state: previous });
    const body = wrapper(page);
    expect(body).toBeDefined();
    expect(body?.tag).not.toMatch(INERT);
    expect(body?.tag).not.toMatch(/aria-busy/);
    expect(count(body?.inner ?? '', START)).toBe(2);
    expect(page).toMatch(HIDDEN_TODAY);
  });
});

describe('TodayView with neither state nor previous (plan Step 1, Step 2)', () => {
  it('shows no list, only an empty role=status paragraph', () => {
    const page = render({});
    expect(page).not.toContain('class="round-list"');
    expect(count(page, START)).toBe(0);
    expect(page).toMatch(/<p\b[^>]*role="status"[^>]*>\s*<\/p>/);
    expect(page).not.toContain('Loading…');
  });
});
