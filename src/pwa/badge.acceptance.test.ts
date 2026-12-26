import { afterEach, describe, expect, it, vi } from 'vitest';
import { askToShow, badgeSupport, permissionNow, showCount, type BadgeSupport } from './badge';

// Acceptance, 17.1 plan v3 Step 2 (badge.ts); lands with Step 2. request.md:14-15 "an app-icon badge
// with the due count"; :73-75 (gate answer 3) "build it behind that prompt". Names, defaults and
// results: plan.md:45-58 and Tests :116-121; R1 (:35-38) only a whole number above 0 shows. The tests
// hand badge.ts fake windows and navigators (or stub the global navigator); nothing of ours is mocked.

// Fakes typed as badge.ts types its parameters (Window, typeof window …).
type Win = NonNullable<Parameters<typeof badgeSupport>[0]>;
type AskWin = NonNullable<Parameters<typeof permissionNow>[0]> &
  NonNullable<Parameters<typeof askToShow>[0]>;
type Nav = NonNullable<Parameters<typeof showCount>[1]>;
const api = () => ({
  setAppBadge: vi.fn<(n?: number) => Promise<void>>(async () => {}),
  clearAppBadge: vi.fn(async () => {}),
});
/** A window as isInstalledApp reads it (display-mode standalone), with or without the badge API. */
const fakeWindow = (installed: boolean, badgeApi: boolean) =>
  ({
    matchMedia: (query: string) => ({
      matches: installed && /display-mode: ?standalone/.test(query),
    }),
    navigator: badgeApi ? api() : {},
  }) as unknown as Win;
/** A window whose Notification is at `permission` and answers requestPermission with `answer`. */
const notifying = (permission: string, answer: () => Promise<string> = async () => permission) => {
  const requestPermission = vi.fn(answer);
  const win = { Notification: { permission, requestPermission } } as unknown as AskWin;
  return { win, requestPermission };
};
type Listener = (reason: unknown) => void;
const proc = (
  globalThis as unknown as { process: Record<'on' | 'off', (e: string, f: Listener) => void> }
).process;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const refuseNow = () => {
  throw new DOMException('No', 'InvalidStateError');
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('badgeSupport (plan Step 2)', () => {
  // plan.md:47-50 "not installed → 'tab' (checked first …); installed without setAppBadge → 'none';
  // else 'app'"; Tests :118-119
  it.each<[string, BadgeSupport, Win]>([
    ['a Safari tab without the API', 'tab', fakeWindow(false, false)],
    ['a Safari tab with the API', 'tab', fakeWindow(false, true)],
    ['the installed app without the API (iOS before 16.4)', 'none', fakeWindow(true, false)],
    ['the installed app with the API', 'app', fakeWindow(true, true)],
  ])('%s → %s', (_, expected, win) => {
    expect(badgeSupport(win)).toBe(expected);
  });

  // plan.md:47 "badgeSupport(win = globalThis.window): no window → 'none'" (Node has none, :30)
  it("is 'none' with no window, given or by default", () => {
    expect(badgeSupport(undefined)).toBe('none');
    expect(badgeSupport()).toBe('none');
  });
});

describe('showCount (plan Step 2)', () => {
  // plan.md:51-52 "a whole number above 0 → setAppBadge(count)"; request.md:69-72 cards left today
  it.each([5, 1, 120])('shows %i with setAppBadge', (count) => {
    const nav = api();
    showCount(count, nav as unknown as Nav);
    expect([nav.setAppBadge.mock.calls, nav.clearAppBadge.mock.calls]).toEqual([[[count]], []]);
  });

  // plan.md:52 "anything else → clearAppBadge()"; Tests :116-117 "0 …; 2.5 / −1 / NaN → cleared"
  it.each([0, 2.5, -1, Number.NaN, Number.POSITIVE_INFINITY])('clears the icon for %d', (count) => {
    const nav = api();
    showCount(count, nav as unknown as Nav);
    expect([nav.setAppBadge.mock.calls, nav.clearAppBadge.mock.calls]).toEqual([[], [[]]]);
  });

  // plan.md:51 "nav = globalThis.navigator"
  it('uses the global navigator by default', () => {
    const nav = api();
    vi.stubGlobal('navigator', nav);
    showCount(3);
    expect(nav.setAppBadge.mock.calls).toEqual([[3]]);
  });

  // plan.md:52-53 "A missing API does nothing … Never throws", an API that throws at once included
  it.each<[string, object]>([
    ['no badge API', {}],
    ['only setAppBadge', { setAppBadge: async () => {} }],
    ['an API that throws at once', { setAppBadge: refuseNow, clearAppBadge: refuseNow }],
  ])('does not throw with %s', (_, nav) => {
    expect(() => [4, 0].forEach((n) => showCount(n, nav as Nav))).not.toThrow();
  });

  // plan.md:52-53 "a rejected promise is caught"; Tests :116-117 "no unhandled rejection". Plain
  // functions, not vi.fn: a spy handles the promises it returns, which would hide the rejection.
  it('leaves no unhandled rejection when the API rejects', async () => {
    const asked: string[] = [];
    const refuse = () => Promise.reject(new DOMException('Not allowed', 'NotAllowedError'));
    const nav = {
      setAppBadge: (n: number) => (asked.push(`set ${n}`), refuse()),
      clearAppBadge: () => (asked.push('clear'), refuse()),
    };
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => void unhandled.push(reason);
    proc.on('unhandledRejection', onUnhandled);
    try {
      showCount(6, nav as unknown as Nav);
      showCount(0, nav as unknown as Nav);
      await tick();
      await tick();
    } finally {
      proc.off('unhandledRejection', onUnhandled);
    }
    expect([asked, unhandled]).toEqual([['set 6', 'clear'], []]);
  });
});

describe('permissionNow and askToShow (plan Step 2)', () => {
  // plan.md:54-55 "('default' → 'ask'); no Notification → 'granted'"; Tests :120
  it.each([
    ['default', 'ask'],
    ['granted', 'granted'],
    ['denied', 'denied'],
  ])("permissionNow reads '%s' as '%s'", (permission, expected) => {
    expect(permissionNow(notifying(permission).win)).toBe(expected);
  });

  it("permissionNow is 'granted' with no Notification", () => {
    expect(permissionNow({} as unknown as AskWin)).toBe('granted');
  });

  // plan.md:56-57 "requestPermission() …; a throw or 'default' reads as 'denied'"; Tests :121
  it.each<[string, string, () => Promise<string>]>([
    ['granted', 'granted', async () => 'granted'],
    ['denied', 'denied', async () => 'denied'],
    ['default', 'denied', async () => 'default'],
    ['a rejection', 'denied', () => Promise.reject(new DOMException('Blocked', 'NotAllowedError'))],
    ['a throw', 'denied', refuseNow],
  ])("askToShow asks once and reads %s as '%s'", async (_, expected, answer) => {
    const { win, requestPermission } = notifying('default', answer);
    await expect(askToShow(win)).resolves.toBe(expected);
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  // plan.md:56 "called inside the tap": asked before askToShow returns, not after an await
  it('askToShow calls requestPermission before it returns', () => {
    const { win, requestPermission } = notifying('default', () => new Promise(() => {}));
    void askToShow(win);
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });
});
