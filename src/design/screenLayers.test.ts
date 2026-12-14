import { describe, expect, it } from 'vitest';
import { nextScreens, withoutLeaving, type Screens } from './screenLayers';

// Sources: request.md:22 ("smooth transitions"), request.md:72 ("motion: screen ... transitions"),
// request.md:99 (plan item: "screen transitions with exits"; outgoing layer kept, then removed),
// request.md:100 ("directional screen transitions with exit"); plan.md Step 1.
// Assumed signature: nextScreens(prev: Screens | undefined, key, node, depth): Screens, where
// `undefined` means the first render (no previous screen).

const today = 'Today node';
const stats = 'Stats node';
const round = 'Round node';

const first = (): Screens => nextScreens(undefined, 'today', today, 0);

describe('nextScreens', () => {
  it('starts with the first screen alone, nothing leaving', () => {
    const screens = first();
    expect(screens).toMatchObject({ key: 'today', node: today, depth: 0 });
    expect(screens.leaving).toBeUndefined();
  });

  // request.md:100 "directional": going deeper slides forward.
  it('a new deeper screen keeps the old one as leaving, direction forward', () => {
    const screens = nextScreens(first(), 'stats', stats, 1);
    expect(screens).toMatchObject({ key: 'stats', node: stats, depth: 1 });
    expect(screens.leaving).toEqual({ key: 'today', node: today, direction: 'forward' });
  });

  it('going back to a shallower screen runs direction back', () => {
    const atStats = nextScreens(first(), 'stats', stats, 1);
    const screens = nextScreens(atStats, 'today', today, 0);
    expect(screens).toMatchObject({ key: 'today', node: today, depth: 0 });
    expect(screens.leaving).toEqual({ key: 'stats', node: stats, direction: 'back' });
  });

  it('a change between screens of equal depth runs forward', () => {
    const atStats = nextScreens(first(), 'stats', stats, 1);
    expect(nextScreens(atStats, 'round-1', round, 1).leaving?.direction).toBe('forward');
  });

  it('the same key updates the node and keeps the leaving screen', () => {
    const atStats = nextScreens(first(), 'stats', stats, 1);
    const updated = nextScreens(atStats, 'stats', 'Stats loaded', 1);
    expect(updated).toMatchObject({ key: 'stats', node: 'Stats loaded', depth: 1 });
    expect(updated.leaving).toEqual({ key: 'today', node: today, direction: 'forward' });
  });

  it('the same key with nothing leaving stays with nothing leaving', () => {
    expect(nextScreens(first(), 'today', 'Today again', 0).leaving).toBeUndefined();
  });

  // request.md:99: one outgoing layer; a quick second change replaces it (never two).
  it('a second change replaces the earlier leaving screen', () => {
    const atStats = nextScreens(first(), 'stats', stats, 1);
    const inRound = nextScreens(atStats, 'round-1', round, 1);
    expect(inRound.leaving).toEqual({ key: 'stats', node: stats, direction: 'forward' });
  });

  it('freezes the leaving node as it was last shown', () => {
    const atStats = nextScreens(first(), 'stats', stats, 1);
    const loaded = nextScreens(atStats, 'stats', 'Stats loaded', 1);
    expect(nextScreens(loaded, 'today', today, 0).leaving?.node).toBe('Stats loaded');
  });

  it('does not change the previous Screens', () => {
    const start = first();
    nextScreens(start, 'stats', stats, 1);
    expect(start.leaving).toBeUndefined();
    expect(start.key).toBe('today');
  });
});

// request.md:99: the outgoing layer is removed (by a timer) once the exit is over.
describe('withoutLeaving', () => {
  it('drops the leaving screen and keeps the current one', () => {
    const atStats = nextScreens(first(), 'stats', stats, 1);
    const settled = withoutLeaving(atStats);
    expect(settled).toMatchObject({ key: 'stats', node: stats, depth: 1 });
    expect(settled.leaving).toBeUndefined();
  });

  it('does not change its argument', () => {
    const atStats = nextScreens(first(), 'stats', stats, 1);
    withoutLeaving(atStats);
    expect(atStats.leaving).toBeDefined();
  });

  it('is harmless with nothing leaving', () => {
    expect(withoutLeaving(first())).toMatchObject({ key: 'today', node: today, depth: 0 });
  });
});

// Review C1: Backup → Today → Backup inside 240ms must mount a fresh Backup, not reuse its leaving copy.
describe('returning to the leaving screen', () => {
  it('gives the returning screen a different visit from the copy still leaving', () => {
    const backup = nextScreens(undefined, 'backup', 'Backup', 1);
    const today = nextScreens(backup, 'today', 'Today', 0);
    const again = nextScreens(today, 'backup', 'Backup', 1);
    expect(again.leaving?.key).toBe('today');
    expect(again.visit).not.toBe(backup.visit);
    expect(again.visit - 1).toBe(today.visit);
  });
});
