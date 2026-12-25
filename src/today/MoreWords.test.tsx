import type { ComponentChildren } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { MoreWordsScreen, MoreWordsView } from './MoreWords';
import { buttons, elements, text } from './testVnodes';

// MoreWordsScreen keeps its state in useState: a stand-in holds it in slots between renders, with
// each render reading them back in call order (no DOM in these tests). Its focus ref and effect
// (16.9b: focus to the title after an add) have nothing to do here.
const hooks = vi.hoisted(() => ({ slots: [] as unknown[], i: 0 }));
vi.mock('../design/focus', () => ({ useFocusOnChange: () => {} }));
vi.mock('preact/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('preact/hooks')>()),
  useRef: (current: unknown) => ({ current }),
  useState: (init: unknown) => {
    const i = hooks.i++;
    if (!(i in hooks.slots)) hooks.slots[i] = init;
    const set = (next: unknown) => {
      hooks.slots[i] = typeof next === 'function' ? next(hooks.slots[i]) : next;
    };
    return [hooks.slots[i], set];
  },
}));

const noop = () => {};
const card: StoredCard = {
  ...{ key: 'id:kot', front: 'кот', back: 'cat', tags: [], archived: false, createdAt: 1 },
  schedule: { due: 2, lastReview: 1, stability: 3, difficulty: 5, reps: 2, lapses: 0 },
};
const render = (): ComponentChildren => {
  hooks.i = 0;
  return MoreWordsScreen({
    ...{ cards: [card], paused: [], reverseDecks: [] },
    ...{ onBack: noop, onDecks: noop, onImport: noop },
  }) as ComponentChildren;
};
const tap = (label: string) => {
  const found = buttons(render()).find((b) => text(b).trim() === label);
  expect(found, label).toBeDefined();
  found!.props.onClick?.();
};
const withRole = (role: string) =>
  elements(render())
    .filter((el) => el.props.role === role)
    .map((el) => text(el).trim())
    .filter(Boolean);
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const stubNavigator = (share: () => Promise<void>, writeText: () => Promise<void>) =>
  vi.stubGlobal('navigator', { canShare: () => true, share, clipboard: { writeText } });
const openAi = () => {
  const ai = buttons(render()).find((b) => text(b).startsWith('Add with AI'));
  ai!.props.onClick?.();
};

afterEach(() => {
  hooks.slots = [];
  vi.unstubAllGlobals();
});

describe('Add words, Gate 1 answers', () => {
  it('says "word" for one word Back to front can ask the other way round', () => {
    const shown = text(
      MoreWordsView({
        ...{ line: 'You have no new words left.', decks: ['My words'], backToFront: 1 },
        ...{ aiOpen: false, onBack: noop, onDecks: noop, onImport: noop },
        ...{ onToggleAi: noop, onCopy: noop, onShare: noop },
      }) as ComponentChildren,
    );
    expect(shown).toContain('Ask your 1 word the other way round');
  });

  it('clears a share error when Copy then works', async () => {
    stubNavigator(
      () => Promise.reject(new DOMException('x', 'NotAllowedError')),
      () => Promise.resolve(),
    );
    openAi();
    tap('Share My words as CSV');
    await flush();
    expect(withRole('alert')).toHaveLength(1);
    tap('Copy the request');
    await flush();
    expect([withRole('alert'), withRole('status')]).toEqual([[], ['Copied']]);
  });

  it('clears "Copied" when a share then fails', async () => {
    stubNavigator(
      () => Promise.reject(new DOMException('x', 'NotAllowedError')),
      () => Promise.resolve(),
    );
    openAi();
    tap('Copy the request');
    await flush();
    expect(withRole('status')).toEqual(['Copied']);
    tap('Share My words as CSV');
    await flush();
    expect(withRole('status')).toEqual([]);
    expect(withRole('alert')).toHaveLength(1);
  });
});
