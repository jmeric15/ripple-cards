import { Fragment, h, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { BackupView } from '../backup/BackupScreen';
import { ImportView } from '../import/ImportScreen';
import { SettingsView } from '../settings/SettingsScreen';
import { StatsView } from '../stats/StatsScreen';
import type { StatsState } from '../stats/statsActions';
import { RoundView } from '../today/Round';
import { TodayView } from '../today/TodayScreen';
import type { TodayState } from '../today/todayActions';
import { focusDue } from './focus';

// Sources: plan.md:12-25 (focusDue; screen targets carry data-focus="screen" and tabIndex -1;
// Today's hidden h1 (h2 before M7) first in a Fragment that every branch returns), :37, :74-77 (step 1).
const CARD = { key: 'a', front: 'gato', back: 'cat', tags: [], archived: false, createdAt: 1 };
// The opening tag of the element whose text starts with `text`.
const openTag = (html: string, text: string) =>
  new RegExp(`<[a-z0-9]+\\b[^<>]*>\\s*${text}`).exec(html)?.[0] ?? '';
const isTarget = (tag: string) =>
  tag.includes('data-focus="screen"') && tag.includes('tabindex="-1"');

// plan.md:12-14 true only when there was a previous key and it differs
it.each([
  ['the first render', undefined, 'today', false],
  ['a render that keeps the key', 'today', 'today', false],
  ['a new key', 'today', 'stats', true],
] as const)('focusDue: %s → %s', (_, previous, key, due) => {
  expect(focusDue(previous, key)).toBe(due);
});

describe('screen focus targets', () => {
  const idle = { status: 'idle' };
  const stats: StatsState = { status: 'ready', todayKey: '2026-12-13', days: [], log: [] };
  const settings = { dailyGoal: { minutes: 15 }, accentsMustMatch: false };
  const round = { pending: [{ card: CARD, reask: false }] };
  // plan.md:19-20, 76-77 the existing h2 on Import, Backup and Settings; a round's "N left"
  it.each([
    ['Import', ImportView, { installed: true, state: idle }, 'Import cards'],
    ['Backup', BackupView, { installed: true, restore: idle, saving: false }, 'Backup'],
    ['Settings', SettingsView, { settings }, 'Settings'],
    ['a round', RoundView, { session: round, pool: [], game: 'flip', step: {} }, '1 left'],
  ] as const)('%s: "%s" is the target', (_, view, props, text) => {
    const html = renderToString(h(view as never, { dayKey: '2026-12-13', ...props } as never));
    expect(isTarget(openTag(html, text))).toBe(true);
  });

  // plan.md:20-25, 76-77 Today: loading, error and ready each return a Fragment whose first child
  // is the visually hidden h1 "Today", outside section.today
  it.each([
    ['loading', undefined],
    ['error', { status: 'error', message: 'boom' }],
    ['ready', { status: 'ready', day: undefined, cards: [CARD], streak: 0 }],
  ] as [string, TodayState | undefined][])('Today %s starts with the hidden h1', (_, state) => {
    const props = { state, backupDue: false } as Parameters<typeof TodayView>[0];
    expect((TodayView(props) as VNode).type).toBe(Fragment);
    const h1 = /^<h1\b[^>]*>Today<\/h1>/.exec(renderToString(h(TodayView, props)))?.[0] ?? '';
    expect(isTarget(h1)).toBe(true);
    expect(h1).toMatch(/class="[^"]*\bvisually-hidden\b/);
  });

  // Gate 1 answer 1 (req: "focus the Stats heading"): every StatsView branch returns section.stats
  // whose first child is the "Stats" h2 target, so focus lands even while it loads
  it.each([
    ['loading', undefined],
    ['error', { status: 'error', message: 'boom' }],
    ['ready', stats],
  ] as [string, StatsState | undefined][])('Stats %s starts with the h2', (_, state) => {
    const props = { state, cards: [CARD], streak: 0, now: 0 } as never;
    // Code review r1: a section, not a Fragment, so the heading keeps .stats spacing
    expect((StatsView(props) as VNode).type).toBe('section');
    const html = renderToString(h(StatsView, props));
    expect(isTarget(/^<section[^>]*><h2\b[^>]*>Stats<\/h2>/.exec(html)?.[0] ?? '')).toBe(true);
  });
});
