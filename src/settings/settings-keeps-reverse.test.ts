import type { VNode } from 'preact';
import { afterEach, expect, it, vi } from 'vitest';
import { buttons } from '../today/testVnodes';
import { DEFAULT_SETTINGS, readSettings, saveSettings } from './settings';
import { SettingsScreen } from './SettingsScreen';

// SettingsScreen called as a function: its state is the mount-time value, as on screen.
vi.mock('preact/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('preact/hooks')>()),
  useState: (init: unknown) => [
    typeof init === 'function' ? (init as () => unknown)() : init,
    () => {},
  ],
  // M17 17.1: SettingsScreen's focus effect (Count on the app icon) needs a render; none here.
  useRef: (current: unknown) => ({ current }),
  useEffect: () => {},
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

// M11 9.1a: the Decks screen sets reverseDecks; Settings opened before must not write it back.
it('a change in Settings keeps the reverseDecks saved meanwhile', () => {
  const map = new Map<string, string>();
  const store = { getItem: (k: string) => map.get(k) ?? null, setItem: map.set.bind(map) };
  vi.stubGlobal('localStorage', store);
  saveSettings({ ...DEFAULT_SETTINGS }, store);
  const tree = (SettingsScreen as (p: { onBack: () => void }) => VNode)({ onBack: () => {} });
  saveSettings({ ...readSettings(store), reverseDecks: ['Spanish'] }, store);
  const accents = buttons(tree).find(
    (b) => (b.props as Record<string, unknown>)['aria-labelledby'] === 'accents-label',
  );
  accents?.props.onClick?.();
  expect(readSettings(store)).toMatchObject({ accentsMustMatch: true, reverseDecks: ['Spanish'] });
});
