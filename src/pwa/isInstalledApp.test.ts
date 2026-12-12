import { describe, expect, it } from 'vitest';
import { isInstalledApp } from './isInstalledApp';

// Sources: plan.md Step 2 ("`(display-mode: standalone)` matches, or `navigator.standalone ===
// true` (older iOS)"; "over a fake window (4 cases)"); project-plan PR 5 (import only in the
// installed app).
const fakeWindow = (standaloneQuery: boolean, standalone?: boolean) =>
  ({
    matchMedia: (query: string) => ({
      matches: standaloneQuery && /display-mode:\s*standalone/.test(query),
    }),
    navigator: { standalone },
  }) as unknown as Window;

describe('isInstalledApp', () => {
  it.each([
    ['display-mode standalone', fakeWindow(true), true],
    ['older iOS navigator.standalone', fakeWindow(false, true), true],
    ['a Safari tab (standalone false)', fakeWindow(false, false), false],
    ['a desktop browser (no standalone)', fakeWindow(false), false],
  ])('%s → %s', (_, win, expected) => {
    expect(isInstalledApp(win)).toBe(expected);
  });
});
