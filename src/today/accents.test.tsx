import { options, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { Round, RoundView, withTyped } from './Round';
import { checkTyped } from './typing';

// A pass-through spy, to see what Round's typed answer was checked as.
vi.mock('./typing', async (importOriginal) => {
  const real = await importOriginal<typeof import('./typing')>();
  return { ...real, checkTyped: vi.fn(real.checkTyped) };
});

// Sources: plan.md "Accents reach the checker" (34–40), "й stays a letter" (41–47), step 3 (68–73).
// Precomposed é (U+00E9), й (U+0439), ё (U+0451), and a combining acute (U+0301).
const [CAFE_ACUTE, I_SHORT, YO, ACUTE] = ['café', 'й', 'ё', '́'];
const card = (back: string): StoredCard => ({
  ...{ key: 'a', front: 'f', back, tags: [], archived: false, createdAt: 1 },
});

describe('checkTyped accents', () => {
  it.each([
    // plan.md:69–70 accents ignored (the default)
    ['cafe', CAFE_ACUTE, undefined, 'right'],
    ['и', I_SHORT, undefined, 'wrong'], // plan.md:41–43 й stays a letter
    ['е', YO, undefined, 'right'], // plan.md:45–46 ё still folds to е
    ['пиво', `пи${ACUTE}во`, undefined, 'right'], // plan.md:44 a stress mark is stripped
    ['иван', `Ива${ACUTE}н`, undefined, 'right'],
    // plan.md:70–72 accents must match
    ['cafe', CAFE_ACUTE, true, 'wrong'], // 4 letters: no typo allowance
    ['cafes', `${CAFE_ACUTE}s`, true, 'typo'],
    [CAFE_ACUTE, CAFE_ACUTE, true, 'right'],
    [CAFE_ACUTE, `cafe${ACUTE}`, true, 'right'], // plan.md:38 a decomposed back, after NFC
    [CAFE_ACUTE, 'cafe', true, 'wrong'], // plan.md:37 an extra accent counts the same way
    ['е', YO, true, 'wrong'], // plan.md:46 with accents counted ё is distinct
  ] as const)('%j for back %j, must match %s → %s', (typed, back, mustMatch, want) => {
    expect(checkTyped(typed, back, mustMatch)).toBe(want);
  });
});

// plan.md:39 withTyped(step, text, answer, now, accentsMustMatch)
it('withTyped passes accentsMustMatch to the check', () => {
  const step = { revealed: false };
  expect(withTyped(step, 'cafe', card(CAFE_ACUTE).back, 0).typed?.result).toBe('right');
  expect(withTyped(step, 'cafe', card(CAFE_ACUTE).back, 0, true).typed?.result).toBe('wrong');
});

// plan.md:39–40, 72–73: Round's optional accentsMustMatch prop (default false) reaches the check.
// RoundView's onSubmit is captured while Round renders, then "cafe" is submitted for "café".
it.each([
  [true, 'wrong'],
  [undefined, 'right'],
])('Round with accentsMustMatch %s checks "cafe" for "café" as %s', (mustMatch, want) => {
  vi.mocked(checkTyped).mockClear();
  let onSubmit: ((text: string) => void) | undefined;
  const previous = options.vnode;
  options.vnode = (vnode: VNode) => {
    if (vnode.type === RoundView) ({ onSubmit } = vnode.props as { onSubmit?: typeof onSubmit });
    previous?.(vnode);
  };
  const day = { day: '2026-03-10', reviews: ['a'], newCards: [], answered: {} };
  const props = {
    day,
    pool: [],
    live: [card(CAFE_ACUTE)],
    game: 'typing' as const,
    onExit: () => {},
  };
  try {
    renderToString(<Round {...props} accentsMustMatch={mustMatch} />);
  } finally {
    options.vnode = previous;
  }
  onSubmit?.('cafe');
  expect(vi.mocked(checkTyped).mock.results.at(-1)?.value).toBe(want);
});
