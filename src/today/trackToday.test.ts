import { describe, expect, it, vi } from 'vitest';
import type { TodayState } from './todayActions';
import { trackToday } from './TodayScreen';

// Review fix: a load that resolves after stop() (the user already started a round) is ignored.
const READY: TodayState = { status: 'ready', day: undefined, cards: [], streak: 0 };
const deferredLoad = () => {
  let resolve!: (state: TodayState) => void;
  const load = vi.fn(() => new Promise<TodayState>((r) => (resolve = r)));
  return { load, resolve: (state: TodayState) => resolve(state) };
};
const doc = Object.assign(new EventTarget(), { visibilityState: 'hidden' }) as never;

describe('trackToday', () => {
  it.each([
    ['passes on a load that finishes while tracking', false, [[READY]]],
    ['ignores a load that finishes after stop()', true, []],
  ])('%s', async (_, stopFirst, calls) => {
    const { load, resolve } = deferredLoad();
    const onState = vi.fn();
    const stop = trackToday(onState, { load, doc });
    if (stopFirst) stop();
    resolve(READY);
    await Promise.resolve();
    stop();
    expect(onState.mock.calls).toEqual(calls);
  });
});
