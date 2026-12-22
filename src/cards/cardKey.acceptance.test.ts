import { describe, expect, it } from 'vitest';
import { APP_ID_PREFIX, cardKey, isAppMade, newAppId } from './cardKey';

// Acceptance, plan step 2 (plan.md:29-32); request.md:198 "5.4 Stable card ids".
describe('app-made ids', () => {
  // plan.md:30-31 `app-` + crypto.randomUUID(); plan.md:9 key `id:app-<uuid>`
  it('makes a fresh app- id from a UUID each time', () => {
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    const [a, b] = [newAppId(), newAppId()];
    expect(APP_ID_PREFIX).toBe('app-');
    expect(a.slice(4)).toMatch(UUID);
    expect(a.startsWith('app-')).toBe(true);
    expect(a).not.toBe(b);
    expect(cardKey({ id: a, front: 'perro' })).toBe(`id:${a}`);
  });

  // plan.md:32 isAppMade: the id starts with the prefix
  it.each([
    [{ id: 'app-1234' }, true],
    [{ id: 'anki-guid' }, false],
    [{}, false],
  ])('isAppMade(%j) is %s', (card, expected) => {
    expect(isAppMade(card)).toBe(expected);
  });
});
