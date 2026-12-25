import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayState } from './todayActions';
import { screenFor, TodayScreen, TodayView, watchToday } from './TodayScreen';
import { OPTIONAL_ICON } from '../design/testReading';

// Sources: plan.md Step 2 (TodayView states in check order, watchToday, TodayScreen, test list);
// request.md "A day with nothing due or new counts as complete" and "The checklist resets at local
// midnight". Notation: 'a b' = cards a, b; 'x!' = an archived card.
const words = (list: string) => list.split(' ').filter(Boolean);
const cards = (list: string): StoredCard[] =>
  words(list).map((w) => {
    const key = w.replace('!', '');
    return { key, front: key, back: key, tags: [], archived: w.endsWith('!'), createdAt: 1 };
  });
const day = (queue: string, answered: Record<string, Outcome> = {}): DayRecord => ({
  ...{ day: '2026-03-10', reviews: words(queue), newCards: [] },
  answered,
});
const ready = (stored: string, record?: DayRecord): TodayState => ({
  status: 'ready',
  day: record,
  cards: cards(stored),
  streak: 0,
});

type Props = Parameters<typeof TodayView>[0];
const props = (state: TodayState | undefined, overrides: Partial<Props> = {}): Props => ({
  state,
  onStart: () => {},
  onImport: () => {},
  onStats: () => {},
  backupDue: false,
  onBackup: () => {},
  onSettings: () => {},
  onRetry: () => {},
  ...overrides,
});
const html = (state: TodayState | undefined) => renderToString(<TodayView {...props(state)} />);
const shown = (markup: string) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const importButtons = (markup: string) =>
  markup.match(
    new RegExp(String.raw`<button\b[^>]*>\s*${OPTIONAL_ICON}\s*Import cards\s*</button>`, 'g'),
  )?.length ?? 0;

// Walks the vnode tree, calling function components, to find a button by its text and click it.
type Node = VNode<{ onClick?: () => void; children?: ComponentChildren }>;
const expand = (node: Node) => (node.type as (p: object) => ComponentChildren)(node.props);
const text = (node: ComponentChildren): string => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  const vnode = node as Node;
  return text(typeof vnode.type === 'function' ? expand(vnode) : vnode.props.children);
};
const buttons = (node: ComponentChildren): Node[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(buttons);
  const vnode = node as Node;
  if (typeof vnode.type === 'function') return buttons(expand(vnode));
  return [...(vnode.type === 'button' ? [vnode] : []), ...buttons(vnode.props.children)];
};
const click = (state: TodayState, label: RegExp, overrides: Partial<Props>) => {
  const button = buttons(TodayView(props(state, overrides))).find((b) => label.test(text(b)));
  if (!button) throw new Error(`no button labelled ${label}`);
  button.props.onClick?.();
};

const NO_CARDS = 'Add some words to start';
const NOTHING_DUE = 'Nothing due today';
const ARCHIVED =
  'All your cards are archived. Bring some back from the Word list, or paste a list or import a file.';
const DONE = 'Day complete!';
const pip = (pose: string) => `aria-label="Pip the brain, ${pose}"`;

describe('TodayView', () => {
  // plan Step 2: loading → "nothing but a polite 'Loading…' (role="status")"; M2 PR 7: the word
  // waits for LOADING_DELAY_MS, so the first render's status line is empty.
  it('shows only a polite, still-empty status line while loading', () => {
    const page = html(undefined);
    expect(page).toMatch(/<p\b[^>]*role="status"[^>]*>\s*<\/p>/);
    expect(page).not.toContain('<button');
    expect(shown(page)).not.toMatch(/\bcards?\b/);
  });

  // plan Step 2: error → the message (role="alert") and "Try again", which retries
  it('shows the error and Try again, which calls onRetry', () => {
    const state: TodayState = { status: 'error', message: "Couldn't load today's cards: boom" };
    const page = html(state);
    expect(page).toMatch(/role="alert"[^>]*>[\s\S]*boom/);
    expect(shown(page)).toContain('Try again');
    expect(importButtons(page)).toBe(0);
    const onRetry = vi.fn();
    click(state, /Try again/, { onRetry });
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  // plan Step 2: checked in order — no active cards → Pip happy + NO_CARDS; nothing due (no record,
  // or a record with 0 live cards) → Pip sleepy + NOTHING_DUE; the ring never gets 0/0
  it.each([
    ['no cards at all', ready(''), NO_CARDS, 'happy'],
    // PR 13b plan step 3: archived cards get their own line
    ['only archived cards', ready('a! b!'), ARCHIVED, 'happy'],
    ['only archived cards, with a record', ready('a! b!', day('a b')), ARCHIVED, 'happy'],
    ['active cards, no record', ready('a b'), NOTHING_DUE, 'sleepy'],
    ['a record of archived and missing keys', ready('a x!', day('x gone')), NOTHING_DUE, 'sleepy'],
    ['an empty record', ready('a', day('')), NOTHING_DUE, 'sleepy'],
  ])('%s → %s', (_, state, message, pose) => {
    const page = html(state);
    expect(shown(page)).toContain(message);
    expect(page).toContain(pip(pose));
    const others = [NO_CARDS, NOTHING_DUE, DONE].filter((m) => m !== message);
    expect(others.filter((m) => page.includes(m))).toEqual([]);
    expect(page).not.toContain('role="progressbar"');
    expect(page).not.toContain('NaN');
  });

  // review finding 4: a card answered and archived since leaves the day's total and its done count
  it('leaves an archived answered card out of the count', () => {
    const page = html(ready('a! b c', day('a b c', { a: 'right' })));
    // M14 14.4a: the count reads "2 cards left" on the Today line; "2 cards" is the row's status
    // (M14 14.3a-3: "2 · 1 min", the word " cards" for VoiceOver only; M14 14.3b-3: the round to do
    // now shows "Start ›", its count for VoiceOver only).
    expect(page).toContain('>2 cards left');
    expect(page).toMatch(/class="visually-hidden">2<span class="visually-hidden"> cards</);
    // 14.4a-2 review cr1-1: "2 cards left" reads the same either way; a finished day tells them
    // apart (counting the archived card would read "3 cards done").
    const finished = html(ready('a! b c', day('a b c', { a: 'right', b: 'right', c: 'right' })));
    expect(finished).toContain('>2 cards done');
  });

  // plan Step 2: the one "Import cards" button in every ready state, calling onImport
  it.each([
    ['no cards', ready('')],
    ['nothing due', ready('a')],
    ['in progress', ready('a b', day('a b'))],
    ['complete', ready('a', day('a', { a: 'right' }))],
  ])('%s has exactly one Import cards button, calling onImport', (_, state) => {
    expect(importButtons(html(state))).toBe(1);
    const onImport = vi.fn();
    click(state, /Import cards/, { onImport });
    expect(onImport).toHaveBeenCalledTimes(1);
  });
});

describe('watchToday', () => {
  // Tokyo (UTC+9, no DST): NOW is 23:58 on 2026-03-10 local; the next midnight is 2 minutes away.
  const NOW = Date.UTC(2026, 2, 10, 14, 58);
  const MINUTE = 60_000;
  const DAY_MS = 24 * 60 * MINUTE;
  class FakeDoc extends EventTarget {
    visibilityState: 'visible' | 'hidden' = 'hidden';
  }
  const show = (doc: FakeDoc, state: FakeDoc['visibilityState']) => {
    doc.visibilityState = state;
    doc.dispatchEvent(new Event('visibilitychange'));
  };

  // plan Step 2 test: "vi.useFakeTimers(), a fixed zone" — pin it and assert it first
  beforeEach(() => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  // plan Step 2: fires at the next local midnight, then re-arms, "so two midnights in the
  // foreground both reload"
  it('reloads at the next local midnight and again the midnight after', () => {
    const onReload = vi.fn();
    watchToday(onReload, { doc: new FakeDoc() as never });
    vi.advanceTimersByTime(2 * MINUTE - 1000);
    expect(onReload).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(1000);
    expect(onReload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(DAY_MS - 1000);
    expect(onReload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(onReload).toHaveBeenCalledTimes(2);
  });

  // plan Step 2: on visibilitychange "with doc.visibilityState === 'visible'" calls onReload
  it('reloads when the page becomes visible, not when it is hidden', () => {
    const onReload = vi.fn();
    const doc = new FakeDoc();
    watchToday(onReload, { doc: doc as never });
    show(doc, 'hidden');
    expect(onReload).toHaveBeenCalledTimes(0);
    show(doc, 'visible');
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  // plan Step 2: "stop() clears the timer and removes the listener"
  it('does nothing after stop()', () => {
    const onReload = vi.fn();
    const doc = new FakeDoc();
    const stop = watchToday(onReload, { doc: doc as never });
    stop();
    show(doc, 'visible');
    vi.advanceTimersByTime(2 * DAY_MS);
    expect(onReload).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('screenFor', () => {
  // 9 cards → rounds a–e and f–i (plan Step 1)
  const NINE = ready('a b c d e f g h i', day('a b c d e f g h i'));

  // plan Step 1: "TodayScreen falls back to the checklist when [roundAt is] undefined"
  it.each([
    ['the checklist', { screen: 'today' } as const, NINE, 'today'],
    ['import', { screen: 'import' } as const, NINE, 'import'],
    // M4: nine cards make one round
    ['round 1 of 1', { screen: 'round', index: 0 } as const, NINE, 'round-0'],
    ['a round past the last', { screen: 'round', index: 1 } as const, NINE, 'today'],
    ['a round while loading', { screen: 'round', index: 0 } as const, undefined, 'today'],
  ])('%s → %s', (_, mode, state, name) => {
    expect(screenFor(mode, state).name).toBe(name);
  });
});

describe('TodayScreen', () => {
  // plan Step 2 test: "TodayScreen initial render is the loading state" (effects don't run here)
  it('first renders the loading state', () => {
    const page = renderToString(<TodayScreen />);
    expect(page).toMatch(/<p\b[^>]*role="status"[^>]*>\s*<\/p>/);
    expect(page).not.toContain('<button');
  });
});
