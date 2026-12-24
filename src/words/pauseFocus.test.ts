import { describe, expect, it } from 'vitest';
import type { PauseAction } from '../decks/deck';
import { listFocus } from './words';

// Code review r1: focus after a pause change stays on the control pressed; after Study all decks
// (whose button then goes) it moves to the heading instead of dropping to the page.
describe('Decks screen focus after a pause change', () => {
  const after = (lastPause: PauseAction) => listFocus({ decks: { draft: '', lastPause } });

  it.each([
    [
      { kind: 'toggle', deck: 'Spanish' } as const,
      'pause|Spanish',
      '[data-focus="pause"][data-deck="Spanish"]',
    ],
    [
      { kind: 'only', deck: 'Spanish' } as const,
      'only|Spanish',
      '[data-focus="only"][data-deck="Spanish"]',
    ],
    [{ kind: 'all' } as const, 'all-decks', '[data-focus="screen"]'],
  ])('%j focuses %s', (lastPause, key, selector) => {
    expect(after(lastPause)).toEqual({ key, selector });
  });

  it('a rename that lands after a pause still focuses its Rename button', () => {
    const focus = listFocus({
      decks: { draft: '', focusDeck: 'French', lastPause: { kind: 'all' } },
    });
    expect(focus.key).toBe('deck|French');
  });
});
