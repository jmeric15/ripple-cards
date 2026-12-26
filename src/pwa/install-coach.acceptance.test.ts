import { describe, expect, it } from 'vitest';
import { COACH_HIDE_DAYS, coachShown, hideCoach, onAppleTouchDevice } from './installCoach';

// Acceptance, 17.4 plan v3 Step 1 (src/pwa/installCoach.ts); lands with Step 1. Names, signatures
// and the key are plan Step 1's. Behaviour from request.md:16 ("an install coach that spots a Safari
// tab") and, as settled by request.md:62 (plan gate → milestone plan 17.4), the outline at
// .git/ripple-m17-20-plan.md:211-221, cited below as outline:N.
// Seams: a fake window (navigator + matchMedia), a fake key-value store, and `now`.

const NOW = Date.UTC(2026, 11, 26, 9, 30);
const SEVEN_DAYS_MS = 604_800_000; // outline:221 "hides it for 7 days": 7 × 24 × 60 × 60 × 1000
const KEY = 'ripple.installCoach.hiddenUntil'; // plan Step 1

interface FakeNav {
  userAgent: string;
  maxTouchPoints?: number;
  standalone?: boolean;
}
const UA = {
  iPhoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  iPhoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1',
  iPhoneFirefox:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/141.0 Mobile/15E148 Safari/605.1.15',
  iPadMobile:
    'Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  // iPadOS Safari (desktop-class) and a Mac send the same user agent; only touch points differ.
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
  windowsChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
};
const NAV: Record<string, FakeNav> = {
  'iPhone Safari': { userAgent: UA.iPhoneSafari, maxTouchPoints: 5, standalone: false },
  'iPhone Chrome (CriOS)': { userAgent: UA.iPhoneChrome, maxTouchPoints: 5 },
  'iPhone Firefox (FxiOS)': { userAgent: UA.iPhoneFirefox, maxTouchPoints: 5 },
  'iPad (iPad user agent)': { userAgent: UA.iPadMobile, maxTouchPoints: 5, standalone: false },
  'iPad on iPadOS (Macintosh + 5 touch points)': { userAgent: UA.macSafari, maxTouchPoints: 5 },
  'a Mac (Macintosh, 0 touch points)': { userAgent: UA.macSafari, maxTouchPoints: 0 },
  'a Mac (Macintosh, no maxTouchPoints)': { userAgent: UA.macSafari },
  'Android Chrome': { userAgent: UA.androidChrome, maxTouchPoints: 5 },
  'Windows (touch laptop)': { userAgent: UA.windowsChrome, maxTouchPoints: 10 },
};
// outline:211 "on iPhone or iPad (iPadOS reports a Mac: Macintosh plus touch points)";
// outline:216-217 "Other iPhone browsers get the same card"
const APPLE_TOUCH = [
  'iPhone Safari',
  'iPhone Chrome (CriOS)',
  'iPhone Firefox (FxiOS)',
  'iPad (iPad user agent)',
  'iPad on iPadOS (Macintosh + 5 touch points)',
];
// outline:221 "Android and desktop get no coach"
const NOT_APPLE_TOUCH = [
  'a Mac (Macintosh, 0 touch points)',
  'a Mac (Macintosh, no maxTouchPoints)',
  'Android Chrome',
  'Windows (touch laptop)',
];

const asNavigator = (nav: FakeNav) => nav as unknown as Navigator;
/** A window whose `(display-mode: standalone)` query matches only when `installed`. */
const fakeWindow = (nav: FakeNav, { installed = false } = {}) =>
  ({
    navigator: nav,
    matchMedia: (query: string) => ({
      matches: installed && /display-mode:\s*standalone/.test(query),
    }),
  }) as unknown as Window;
const iPhoneTab = () => fakeWindow(NAV['iPhone Safari']);

const fakeStore = (entries: Record<string, string> = {}) => {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};
/** Storage that can't be read or written (private mode, site data blocked). */
const unreadableStore = () => ({
  getItem: (): string | null => {
    throw new Error('SecurityError: storage blocked');
  },
  setItem: (): void => {
    throw new Error('SecurityError: storage blocked');
  },
});
/** Storage that reads but refuses writes (quota). */
const refusingStore = () => ({
  getItem: (): string | null => null,
  setItem: (): void => {
    throw new Error('QuotaExceededError');
  },
});

describe('onAppleTouchDevice (plan Step 1)', () => {
  it.each(APPLE_TOUCH)('%s → true', (name) => {
    expect(onAppleTouchDevice(asNavigator(NAV[name]))).toBe(true);
  });

  it.each(NOT_APPLE_TOUCH)('%s → false', (name) => {
    expect(onAppleTouchDevice(asNavigator(NAV[name]))).toBe(false);
  });
});

// Gate 1 for 17.4 (request.md:96-113), answer 6: `maxTouchPoints > 1`, iPod counted
describe('onAppleTouchDevice: Gate 1 edges (plan Step 1)', () => {
  it('a Mac reporting exactly 1 touch point → false', () => {
    const mac = { userAgent: UA.macSafari, maxTouchPoints: 1 };
    expect(onAppleTouchDevice(asNavigator(mac))).toBe(false);
  });

  it('an iPod touch → true', () => {
    const iPod =
      'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1';
    expect(onAppleTouchDevice(asNavigator({ userAgent: iPod, maxTouchPoints: 5 }))).toBe(true);
  });
});

describe('coachShown: where the coach shows (plan Step 1)', () => {
  // request.md:16 "spots a Safari tab"; outline:211, 216-217
  it.each(APPLE_TOUCH)('a browser tab on %s, nothing stored → shown', (name) => {
    expect(coachShown(fakeWindow(NAV[name]), NOW, fakeStore())).toBe(true);
  });

  // outline:221 "Android and desktop get no coach"
  it.each(NOT_APPLE_TOUCH)('a tab on %s → not shown', (name) => {
    expect(coachShown(fakeWindow(NAV[name]), NOW, fakeStore())).toBe(false);
  });

  // outline:211-212 "never in the installed app"
  it('the installed app, by display-mode standalone → not shown', () => {
    const win = fakeWindow(NAV['iPhone Safari'], { installed: true });
    expect(coachShown(win, NOW, fakeStore())).toBe(false);
  });

  it('the installed app, by navigator.standalone (older iOS) → not shown', () => {
    const win = fakeWindow({ ...NAV['iPhone Safari'], standalone: true });
    expect(coachShown(win, NOW, fakeStore())).toBe(false);
  });

  it('the installed app on iPadOS → not shown', () => {
    const win = fakeWindow(NAV['iPad on iPadOS (Macintosh + 5 touch points)'], { installed: true });
    expect(coachShown(win, NOW, fakeStore())).toBe(false);
  });

  // No window (Node, a prerender): nothing to coach, and no throw (plan Facts: isInstalledApp throws)
  it('no window → not shown, without throwing', () => {
    expect(coachShown(undefined as unknown as Window, NOW, fakeStore())).toBe(false);
  });
});

describe('coachShown: the stored hide time (plan Step 1)', () => {
  // outline:221 "hides it for 7 days (a time in localStorage)"
  it('a hide time still ahead → not shown', () => {
    const store = fakeStore({ [KEY]: String(NOW + 60_000) });
    expect(coachShown(iPhoneTab(), NOW, store)).toBe(false);
  });

  it('a hide time already past → shown', () => {
    const store = fakeStore({ [KEY]: String(NOW - 60_000) });
    expect(coachShown(iPhoneTab(), NOW, store)).toBe(true);
  });

  // Failure paths: storage that can't be read, or holds something that isn't a time, never hides
  // the coach for good (outline:221 hides it only "for 7 days").
  it('storage that throws on read → shown', () => {
    expect(coachShown(iPhoneTab(), NOW, unreadableStore())).toBe(true);
  });

  it.each(['soon', '', 'NaN', '{"until":1}', 'undefined'])(
    'a stored value that is not a time (%j) → shown',
    (garbage) => {
      expect(coachShown(iPhoneTab(), NOW, fakeStore({ [KEY]: garbage }))).toBe(true);
    },
  );

  it('a hide time already past does not bring the coach to Android', () => {
    const store = fakeStore({ [KEY]: String(NOW - 60_000) });
    expect(coachShown(fakeWindow(NAV['Android Chrome']), NOW, store)).toBe(false);
  });
});

describe('hideCoach: Not now hides it for 7 days (plan Step 1)', () => {
  it('COACH_HIDE_DAYS is 7', () => {
    expect(COACH_HIDE_DAYS).toBe(7); // outline:221 "for 7 days"
  });

  it('stores now + 7 days (604,800,000 ms) under ripple.installCoach.hiddenUntil', () => {
    const store = fakeStore();
    hideCoach(NOW, store);
    expect(store.map.has(KEY)).toBe(true);
    expect(Number(store.map.get(KEY))).toBe(NOW + SEVEN_DAYS_MS);
  });

  it.each<[string, number, boolean]>([
    ['at once', 0, false],
    ['a day later', 86_400_000, false],
    ['1 ms before 7 days', SEVEN_DAYS_MS - 1, false],
    ['at 7 days', SEVEN_DAYS_MS, true],
    ['30 days later', 30 * 86_400_000, true],
  ])('then coachShown %s (+%d ms) → %s', (_, after, shown) => {
    const store = fakeStore();
    hideCoach(NOW, store);
    expect(coachShown(iPhoneTab(), NOW + after, store)).toBe(shown);
  });

  // Failure path: a refusing store loses the write but must not throw (Today hides the card itself)
  it.each([
    ['refuses writes', refusingStore],
    ['throws on every call', unreadableStore],
  ])('a store that %s: no throw', (_, make) => {
    const store = make();
    expect(() => hideCoach(NOW, store)).not.toThrow();
  });
});
