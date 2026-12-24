import type { ComponentChildren } from 'preact';
import { describe, expect, it, vi } from 'vitest';
import { parse, splitReducedMotion, values } from '../design/testReading';
import { stylesheets } from './fixtures';
import { SwipeCard, swipeSaid, useSwipe } from './SwipeCard';
import { buttons, byClass, classes, text } from './testVnodes';

// M13 13.7a: moved from speed.test.ts with swipeSaid.
describe('swipeSaid', () => {
  it('says True from 80 px right, False from 80 px left, nothing less', () => {
    expect([0, 79, -79, 80, -80, 200, -200].map(swipeSaid)).toEqual([
      ...[undefined, undefined, undefined],
      ...[true, false, true, false],
    ]);
  });
});

// M13 13.7a plan step 3: the gesture through the interface a round uses (useSwipe called by the
// screen, SwipeCard rendering it), so it stays tested once the Speed round and its tests go (13.7d).
// The hooks shim keeps useState across renders of the host, as the screens' tests do.
const hooks = vi.hoisted(() => ({ slots: [] as { v: unknown }[], i: 0, owned: false }));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  return {
    ...real,
    useState: (init: unknown) => {
      if (!hooks.owned) return [init, () => {}];
      const i = hooks.i++;
      if (!hooks.slots[i]) hooks.slots[i] = { v: init };
      const s = hooks.slots[i];
      const set = (next: unknown) => {
        s.v = typeof next === 'function' ? (next as (v: unknown) => unknown)(s.v) : next;
      };
      return [s.v, set];
    },
  };
});

/** A host asking one card per turn; `turn` moves it on, as an answered question does. */
const mount = () => {
  const onAnswer = vi.fn();
  const host = { turn: 'a', onAnswer, render: (): ComponentChildren => null };
  hooks.slots = [];
  host.render = () => {
    hooks.i = 0;
    hooks.owned = true;
    try {
      const swipe = useSwipe(host.turn, onAnswer);
      return (
        <SwipeCard swipe={swipe}>
          <h3>perro means dog</h3>
        </SwipeCard>
      );
    } finally {
      hooks.owned = false;
    }
  };
  return host;
};
const cardOf = (root: ComponentChildren) => byClass(root, 'swipe-card')[0];
type Pointer = 'Down' | 'Move' | 'Up' | 'Cancel';
const pointer = (root: ComponentChildren, type: Pointer | 'LostCapture', x: number, id = 1) => {
  const name = type === 'LostCapture' ? 'onLostPointerCapture' : `onPointer${type}`;
  const handler = cardOf(root).props[name] as (e: unknown) => void;
  handler({ pointerId: id, clientX: x, currentTarget: { setPointerCapture: vi.fn() } });
};
const offset = (root: ComponentChildren) =>
  (cardOf(root).props.style as Record<string, string>)['--drag'];
const press = (root: ComponentChildren, name: string) =>
  buttons(root).find((b) => text(b).trim() === name)!.props.onClick!();

describe('useSwipe and SwipeCard', () => {
  it('follows the finger, and a swipe of 80 px answers true to the right, false to the left', () => {
    const host = mount();
    pointer(host.render(), 'Down', 100);
    pointer(host.render(), 'Move', 150);
    expect(offset(host.render())).toBe('50');
    expect(classes(cardOf(host.render()))).toContain('swipe-card--dragging');
    pointer(host.render(), 'Up', 180);
    pointer(host.render(), 'Down', 100);
    pointer(host.render(), 'Up', 20);
    expect(host.onAnswer.mock.calls).toEqual([[true], [false]]);
    expect(offset(host.render())).toBe('0');
    expect(classes(cardOf(host.render()))).not.toContain('swipe-card--dragging');
  });

  it('answers nothing for a short drag, a tap, a cancel, a lost capture or an up with no down', () => {
    const host = mount();
    pointer(host.render(), 'Down', 100);
    pointer(host.render(), 'Up', 179);
    pointer(host.render(), 'Down', 100);
    pointer(host.render(), 'Up', 100);
    pointer(host.render(), 'Down', 100);
    pointer(host.render(), 'Cancel', 300);
    pointer(host.render(), 'Up', 300);
    pointer(host.render(), 'Down', 100);
    pointer(host.render(), 'LostCapture', 300);
    pointer(host.render(), 'Up', 300);
    pointer(host.render(), 'Up', 300, 7);
    expect(host.onAnswer).not.toHaveBeenCalled();
    expect(offset(host.render())).toBe('0');
  });

  it('ignores another finger: its moves, its lifts, and its down while one drags', () => {
    const host = mount();
    pointer(host.render(), 'Down', 100, 1);
    pointer(host.render(), 'Move', 300, 2);
    pointer(host.render(), 'Up', 300, 2);
    expect(host.onAnswer).not.toHaveBeenCalled();
    pointer(host.render(), 'Down', 300, 2); // a resting thumb doesn't take the drag over
    pointer(host.render(), 'Move', 200, 1);
    pointer(host.render(), 'Up', 200, 1);
    expect(host.onAnswer.mock.calls).toEqual([[true]]);
  });

  it('True and False answer, and an answer lets go of a finger on the card', () => {
    const host = mount();
    pointer(host.render(), 'Down', 100);
    pointer(host.render(), 'Move', 150);
    press(host.render(), 'True');
    expect(offset(host.render())).toBe('0');
    pointer(host.render(), 'Up', 300); // that finger lifting answers nothing more
    press(host.render(), 'False');
    expect(host.onAnswer.mock.calls).toEqual([[true], [false]]);
  });

  it('a new turn is a new card element, and drops a finger held on the old one', () => {
    const host = mount();
    const first = cardOf(host.render()).key;
    pointer(host.render(), 'Down', 100);
    pointer(host.render(), 'Move', 150);
    host.turn = 'b';
    expect(cardOf(host.render()).key).not.toBe(first);
    expect(offset(host.render())).toBe('0');
    pointer(host.render(), 'Down', 100, 2); // a new finger can start at once
    pointer(host.render(), 'Up', 0, 2);
    expect(host.onAnswer.mock.calls).toEqual([[false]]);
  });

  // Code review r1/r2: hosts never repeat a turn (Swipe.turn); should one, a finger held into a
  // later card and lifted (or taken by the browser) there has let go, so the old drag can't return.
  it.each(['Up', 'Cancel', 'LostCapture'] as const)(
    'a finger held into the next card lets go on %s there, answering nothing',
    (end) => {
      const host = mount();
      pointer(host.render(), 'Down', 100);
      pointer(host.render(), 'Move', 150);
      host.turn = 'b';
      pointer(host.render(), end, 300);
      host.turn = 'a';
      expect(offset(host.render())).toBe('0');
      pointer(host.render(), 'Down', 100, 2);
      pointer(host.render(), 'Up', 200, 2);
      expect(host.onAnswer.mock.calls).toEqual([[true]]);
    },
  );

  it('shows the swipe hint muted, and hidden from VoiceOver (the buttons say it)', () => {
    const [hint] = byClass(mount().render(), 'swipe-card__hint');
    expect(text(hint)).toBe('← False · True →');
    expect(classes(hint)).toContain('muted');
    expect(hint.props['aria-hidden']).toBe('true');
  });

  // The card must not start a scroll or a text selection, and tilts with the drag; under Reduce
  // Motion it still follows the finger (direct control), with no tilt or spring.
  it('CSS: the card takes the horizontal drag and tilts; Reduce Motion keeps only the follow', () => {
    const { outside, reduced } = splitReducedMotion(stylesheets());
    const base = parse(outside);
    expect(values(base, '.swipe-card', 'touch-action')).toEqual(['pan-y']);
    expect(values(base, '.swipe-card', 'user-select')).toEqual(['none']);
    // Safari's own: without them a long press selects text or opens the callout, taking the gesture.
    expect(values(base, '.swipe-card', '-webkit-user-select')).toEqual(['none']);
    expect(values(base, '.swipe-card', '-webkit-touch-callout')).toEqual(['none']);
    expect(values(base, '.swipe-card', 'transform')[0]).toContain('rotate(');
    const calm = parse(reduced);
    expect(values(calm, '.swipe-card', 'transform')).toEqual([
      'translateX(calc(var(--drag, 0) * 1px))',
    ]);
    expect(values(calm, '.swipe-card:not(.swipe-card--dragging)', 'transition')).toEqual(['none']);
  });
});
