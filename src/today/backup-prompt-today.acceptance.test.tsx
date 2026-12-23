import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackupScreen } from '../backup/BackupScreen';
import { localDayKey } from '../schedule/day';
import type { StoredCard } from '../storage/db';
import { props, ready } from './fixtures';
import { buttons, byClass, classes, text } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// Acceptance, plan Step 2 (the card on Today, and TodayScreen's wiring). request.md:61 "A one-time
// backup prompt at milestones: the first 50 words, and a 7-day streak"; request.md:110 (Gate 1 Q7)
// "... Not now also hides the 14-day reminder that day". The card's class, buttons and words are
// plan Step 2 / D6's. TodayScreen is driven through a hooks stand-in (effects run when their deps
// change) with loadToday mocked: the smallest seam, as no existing test renders it loaded.
const hooks = vi.hoisted(() => ({ slots: [] as { v: unknown }[], i: 0, owned: false }));
const loaded = vi.hoisted(() => ({ state: undefined as unknown }));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = <T,>(make: () => T): { v: T } => {
    if (!hooks.owned) return { v: make() };
    const i = hooks.i++;
    if (!hooks.slots[i]) hooks.slots[i] = { v: make() };
    return hooks.slots[i] as { v: T };
  };
  return {
    ...real,
    useState: (init: unknown) => {
      const s = slot(() => (typeof init === 'function' ? (init as () => unknown)() : init));
      const set = (next: unknown) => {
        s.v = typeof next === 'function' ? (next as (v: unknown) => unknown)(s.v) : next;
      };
      return [s.v, set];
    },
    useRef: (init: unknown) => slot(() => ({ current: init })).v,
    useMemo: (fn: () => unknown) => slot(fn).v,
    useEffect: (fn: () => void, deps?: unknown[]) => {
      const s = slot<unknown[] | undefined>(() => undefined);
      if (hooks.owned && (!deps || !s.v || deps.some((d, i) => d !== s.v?.[i]))) {
        s.v = deps ?? [];
        fn();
      }
    },
    useLayoutEffect: () => {},
  };
});
vi.mock('./todayActions', async (importOriginal) => {
  const real = await importOriginal<typeof import('./todayActions')>();
  return { ...real, loadToday: vi.fn(async () => loaded.state) };
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 23, 12);
const NOTE = 'iOS can clear app data, so save a backup now and then.'; // plan Step 2
type ViewProps = Parameters<typeof TodayView>[0];
const view = (extra: Record<string, unknown>) =>
  TodayView({ ...props(ready([])), ...extra } as ViewProps);
const named = (root: ComponentChildren, name: string) =>
  buttons(root).filter((b) => text(b).trim() === name);

describe('the backup prompt card on Today (plan Step 2)', () => {
  it('one milestone: a div.card.backup-prompt note with its line, the note and both buttons', () => {
    const onPromptBackup = vi.fn();
    const onPromptNotNow = vi.fn();
    const root = view({ backupPrompt: ['words50'], onPromptBackup, onPromptNotNow });
    const [card, ...more] = byClass(root, 'backup-prompt');
    expect(card, '.backup-prompt').toBeDefined();
    expect(more).toEqual([]);
    expect(card.type).toBe('div');
    expect(classes(card)).toContain('card');
    expect(card.props.role).toBe('note');
    const words = text(card).replace(/\s+/g, ' ');
    expect(words).toContain('Milestone: 50 words met.'); // plan D6; request.md:110 "50 words met"
    expect(words).toContain(NOTE);
    named(card, 'Save a backup')[0]?.props.onClick?.();
    named(card, 'Not now')[0]?.props.onClick?.();
    expect(onPromptBackup).toHaveBeenCalledTimes(1);
    expect(onPromptNotNow).toHaveBeenCalledTimes(1);
  });

  it('the streak milestone names a 7-day streak', () => {
    const [card] = byClass(view({ backupPrompt: ['streak7'] }), 'backup-prompt');
    expect(text(card)).toContain('Milestone: a 7-day streak.'); // plan D6; request.md:61
  });

  it('two milestones: one card naming both', () => {
    const root = view({ backupPrompt: ['words50', 'streak7'] });
    const cards = byClass(root, 'backup-prompt');
    expect(cards).toHaveLength(1);
    expect(text(cards[0])).toContain('Milestones: 50 words met and a 7-day streak.'); // plan D6
    expect(named(root, 'Not now')).toHaveLength(1);
  });

  // Guards: pass at base too.
  it.each([
    ['an empty list', { backupPrompt: [] }],
    ['the prop left out', {}],
  ])('%s: no card and no Not now', (_, extra) => {
    const root = view(extra);
    expect(byClass(root, 'backup-prompt')).toEqual([]);
    expect(named(root, 'Not now')).toEqual([]);
  });
});

// Gate 1 (Unsettled, plan D5/F3): never two backup cards at once; the prompt takes the 14-day
// reminder's place
describe('one backup card at a time', () => {
  it('with the 14-day reminder due, the prompt shows instead of it', () => {
    expect(named(view({ backupDue: true }), 'Back up now')).toHaveLength(1);
    const root = view({ backupDue: true, backupPrompt: ['words50'] });
    expect(named(root, 'Back up now')).toEqual([]);
    expect(named(root, 'Save a backup')).toHaveLength(1);
  });
});

// ---- TodayScreen wiring ----
const met = (key: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  schedule: { due: NOW + DAY, stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: NOW },
});
const CARDS = Array.from({ length: 50 }, (_, i) => met(`m${i}`)); // 50 met, never backed up
const fakeStore = () => {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
};
type Screen = VNode<ViewProps & { backupPrompt?: string[]; onPromptBackup?: () => void }>;
const renderScreen = (): Screen => {
  hooks.i = 0;
  hooks.owned = true;
  try {
    return (TodayScreen() as VNode<{ children: Screen }>).props.children;
  } finally {
    hooks.owned = false;
  }
};
const mount = async () => {
  renderScreen();
  for (let i = 0; i < 10; i++) await Promise.resolve();
  return renderScreen();
};
const notNow = (screen: Screen) =>
  (screen.props as { onPromptNotNow?: () => void }).onPromptNotNow?.();

describe('TodayScreen wiring (plan Step 2)', () => {
  beforeEach(() => {
    hooks.slots = [];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(NOW);
    vi.stubGlobal('localStorage', fakeStore());
    const noop = () => {};
    const doc = { addEventListener: noop, removeEventListener: noop, querySelector: () => null };
    vi.stubGlobal('document', { ...doc, visibilityState: 'visible' });
    const day = { day: localDayKey(NOW), reviews: ['m0'], newCards: [], answered: {} };
    loaded.state = { status: 'ready', day, cards: CARDS, streak: 0 } satisfies TodayState;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('a loaded day with 50 words met, never backed up: TodayView gets the words50 prompt', async () => {
    const screen = await mount();
    expect(screen.type).toBe(TodayView);
    expect(screen.props.backupPrompt).toEqual(['words50']); // request.md:110 "50 words met"
    expect(screen.props.backupDue).toBe(true); // guard: never backed up, cards 14+ days old
  });

  // request.md:110 "Not now also hides the 14-day reminder that day"; request.md:61 "one-time"
  it('Not now: the prompt and the 14-day reminder are both gone for the loaded day', async () => {
    notNow(await mount());
    const after = renderScreen();
    expect(after.type).toBe(TodayView);
    expect(after.props.backupPrompt ?? []).toEqual([]);
    expect(after.props.backupDue).toBe(false);
  });

  it('Save a backup: opens Backup, and the milestone is seen', async () => {
    (await mount()).props.onPromptBackup?.();
    expect(renderScreen().type).toBe(BackupScreen);
    // Imported here so the TodayView tests above still run before the module exists.
    const { backupPrompt } = await import('../backup/backupPrompt');
    const input = { cards: CARDS, streak: 0, lastBackupAt: undefined, now: NOW };
    expect(backupPrompt(input)).toEqual([]); // the same (stubbed) localStorage TodayScreen uses
  });
});
