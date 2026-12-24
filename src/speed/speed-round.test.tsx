import type { ComponentChildren } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appAudio, playCue } from '../sound/sound';
import type { StoredCard } from '../storage/db';
import { buttons, byClass, elements, text } from '../today/testVnodes';
import { SPEED_MS } from './speed';
import { SpeedRound, type SpeedRoundProps } from './SpeedRound';

// M12 10.1a, plan step 2 and v2 C3/C4: True/False on "word means meaning"; the injected clock
// decides time up and the 300 ms lock; each answer's result is read with the next card; saves
// nothing (SpeedRound imports nothing from storage but its card type).
const hooks = vi.hoisted(() => ({
  ...{ slots: [] as { v: unknown }[], i: 0, owned: false },
  effects: [] as (() => unknown)[],
}));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = <T,>(make: () => T): { v: T } => {
    if (!hooks.owned) return { v: make() };
    const i = hooks.i++;
    if (!hooks.slots[i]) hooks.slots[i] = { v: make() };
    return hooks.slots[i] as { v: T };
  };
  return {
    ...real,
    useState: (init: unknown) => {
      const s = slot(() => (typeof init === 'function' ? (init as () => unknown)() : init));
      const set = (next: unknown) => {
        s.v = typeof next === 'function' ? (next as (v: unknown) => unknown)(s.v) : next;
      };
      return [s.v, set];
    },
    useRef: (init: unknown) => slot(() => ({ current: init })).v,
    // Kept, not run: a test runs the last render's effect itself.
    useEffect: (fn: () => unknown) => {
      if (hooks.owned) hooks.effects.push(fn);
    },
  };
});
vi.mock('../sound/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sound/sound')>()),
  ...{ playCue: vi.fn(), appAudio: vi.fn(() => ({})) },
}));
vi.mock('../design/focus', () => ({ useFocusOnChange: vi.fn() }));

const word = (key: string, back: string): StoredCard => ({
  ...{ key, front: key, back, tags: [], archived: false, createdAt: 1, best: 2 },
});
const WORDS = [
  word('perro', 'dog'),
  word('gato', 'cat'),
  word('casa', 'house'),
  word('sol', 'sun'),
];
let clock = 0;
// random(): word index 0 then a true card, alternating: perro means dog, then gato means cat …
const mount = (extra: Partial<SpeedRoundProps> = {}) => {
  let r = 0;
  const props: SpeedRoundProps = {
    ...{ words: WORDS, now: () => clock, sound: true, onExit: vi.fn() },
    random: () => [0, 0.1][r++ % 2],
    ...extra,
  };
  hooks.slots = [];
  const render = () => {
    hooks.i = 0;
    hooks.effects = [];
    hooks.owned = true;
    try {
      return (SpeedRound as unknown as (p: SpeedRoundProps) => ComponentChildren)(props);
    } finally {
      hooks.owned = false;
    }
  };
  return { props, render };
};
const press = (root: ComponentChildren, name: string) => {
  const button = buttons(root).find((b) => text(b).trim() === name);
  expect(button, name).toBeDefined();
  (button!.props.onClick as () => void)();
};
const cardText = (root: ComponentChildren) =>
  text(byClass(root, 'speed__card')[0]).replace(/\s+/g, ' ').trim();
const statuses = (root: ComponentChildren) =>
  elements(root)
    .filter((el) => el.props.role === 'status')
    .map((el) => text(el).replace(/\s+/g, ' ').trim());

beforeEach(() => {
  clock = 1_000;
  vi.mocked(playCue).mockClear();
  vi.useFakeTimers(); // an effect run by a test starts no real interval
});
afterEach(() => vi.useRealTimers());

describe('SpeedRound', () => {
  it('asks whether the word means the meaning, with the seconds left', () => {
    const { render } = mount();
    const root = render();
    expect(cardText(root)).toBe('perro means dog');
    expect(text(byClass(root, 'speed__time')[0])).toBe('60 seconds left');
    expect(buttons(root).map((b) => text(b).trim())).toEqual(['Stop', 'True', 'False']);
  });

  it('scores an answer, sounds it, and reads the result with the next card', () => {
    const { render } = mount();
    press(render(), 'True');
    const root = render();
    expect(vi.mocked(playCue).mock.calls).toEqual([
      ['right', vi.mocked(appAudio).mock.results[0].value],
    ]);
    expect(cardText(root)).toBe('gato means cat');
    expect(statuses(root)).toContain('✓ Right. gato means cat?');
    clock += 400;
    press(root, 'True');
    expect(statuses(render())).toContain('✓ Right. perro means dog?');
  });

  it('a wrong answer is read as wrong, and silent with Sound off', () => {
    const { render } = mount({ sound: false });
    press(render(), 'False');
    expect(statuses(render())).toContain('✗ Wrong. gato means cat?');
    expect(playCue).not.toHaveBeenCalled();
  });

  it('ignores a second tap within 300 ms, so a double tap counts once', () => {
    const { render } = mount();
    press(render(), 'True');
    clock += 299;
    press(render(), 'True');
    expect(cardText(render())).toBe('gato means cat');
    clock += 1;
    press(render(), 'False');
    expect(cardText(render())).toBe('perro means dog');
  });

  it('at 60 seconds ignores answers and shows the score, even before the countdown redraws', () => {
    const { render } = mount();
    press(render(), 'True'); // right
    clock += 500;
    press(render(), 'False'); // wrong: gato means cat is true
    const before = render();
    clock = 1_000 + SPEED_MS; // time up, no redraw yet
    press(before, 'True');
    const root = render();
    expect(byClass(root, 'speed__card')).toHaveLength(0);
    expect(text(byClass(root, 'speed__over')[0])).toContain('1 right of 2');
    expect(statuses(root)).toContain("Time's up");
    expect(buttons(root).map((b) => text(b).trim())).toEqual(['Stop', 'Play again', 'Back']);
  });

  it('sounds the end once, from the time-up render, and not once left or with Sound off', () => {
    const cueAtEnd = (extra: Partial<SpeedRoundProps>, stop: boolean) => {
      vi.mocked(playCue).mockClear();
      const { render } = mount(extra);
      const playing = render();
      hooks.effects.forEach((fn) => fn()); // the interval's effect: no cue
      if (stop) press(playing, 'Stop');
      clock += SPEED_MS;
      render();
      hooks.effects.forEach((fn) => fn());
      clock -= SPEED_MS;
      return vi.mocked(playCue).mock.calls.filter(([cue]) => cue === 'done').length;
    };
    expect([cueAtEnd({}, false), cueAtEnd({ sound: false }, false), cueAtEnd({}, true)]).toEqual([
      1, 0, 0,
    ]);
  });

  it('shows the time as a bar running down, gone at time up', () => {
    const { render } = mount();
    const bar = () => byClass(render(), 'round-progress__fill--speed')[0];
    expect((bar().props.style as Record<string, string>).transform).toBe('scaleX(1)');
    clock += 30_000;
    expect((bar().props.style as Record<string, string>).transform).toBe('scaleX(0.5)');
    clock += 30_000;
    expect(bar()).toBeUndefined();
  });

  it('tells the time at 30 and 10 seconds', () => {
    const { render } = mount();
    expect(statuses(render())[0]).toBe('');
    clock += 30_000;
    expect(statuses(render())[0]).toBe('30 seconds left');
    clock += 20_000;
    expect(statuses(render())[0]).toBe('10 seconds left');
  });

  it('Play again starts a fresh minute; Back and Stop leave', () => {
    const { props, render } = mount();
    render(); // the round starts at its first render
    clock += SPEED_MS;
    press(render(), 'Play again');
    const root = render();
    expect(text(byClass(root, 'speed__time')[0])).toBe('60 seconds left');
    press(root, 'Stop');
    clock += SPEED_MS;
    press(render(), 'Back');
    expect(props.onExit).toHaveBeenCalledTimes(2);
  });

  describe('swiping the card', () => {
    const cardOf = (root: ComponentChildren) => byClass(root, 'speed__card')[0];
    const pointer = (root: ComponentChildren, type: string, clientX: number, pointerId = 1) => {
      const handler = cardOf(root).props[`onPointer${type}`] as ((e: unknown) => void) | undefined;
      handler!({ pointerId, clientX, currentTarget: { setPointerCapture: vi.fn() } });
    };
    const swipe = (render: () => ComponentChildren, dx: number) => {
      pointer(render(), 'Down', 100);
      pointer(render(), 'Move', 100 + dx);
      pointer(render(), 'Up', 100 + dx);
    };
    const offset = (root: ComponentChildren) =>
      (cardOf(root).props.style as Record<string, string>)['--drag'];

    it('follows the finger, and answers True to the right, False to the left', () => {
      const { render } = mount();
      pointer(render(), 'Down', 100);
      pointer(render(), 'Move', 150);
      expect(offset(render())).toBe('50');
      pointer(render(), 'Up', 200);
      expect(statuses(render())).toContain('✓ Right. gato means cat?');
      clock += 400;
      swipe(render, -100);
      expect(statuses(render())).toContain('✗ Wrong. perro means dog?');
      expect(offset(render())).toBe('0');
    });

    it('answers nothing for a short drag, a tap, a cancel, or an up with no down', () => {
      const { render } = mount();
      swipe(render, 40);
      swipe(render, 0);
      pointer(render(), 'Down', 100);
      pointer(render(), 'Cancel', 300);
      pointer(render(), 'Up', 300);
      pointer(render(), 'Up', 300, 7);
      expect(cardText(render())).toBe('perro means dog');
      expect(offset(render())).toBe('0');
    });

    it("ignores another finger's moves and lifts", () => {
      const { render } = mount();
      pointer(render(), 'Down', 100, 1);
      pointer(render(), 'Move', 300, 2);
      pointer(render(), 'Up', 300, 2);
      expect(cardText(render())).toBe('perro means dog');
      expect(offset(render())).toBe('0');
    });

    it('a drag never carries over to the next card, nor past time up', () => {
      const { render } = mount();
      pointer(render(), 'Down', 100);
      press(render(), 'True');
      pointer(render(), 'Up', 300);
      expect(cardText(render())).toBe('gato means cat'); // only the press answered
      expect(offset(render())).toBe('0');
      clock += 400;
      swipe(render, 100);
      clock += 100; // a second swipe within 300 ms is ignored
      swipe(render, 100);
      expect(cardText(render())).toBe('perro means dog');
      pointer(render(), 'Down', 100);
      const lastDrawn = render(); // a finger lifts before the countdown redraws at time up
      clock = 1_000 + SPEED_MS;
      pointer(lastDrawn, 'Up', 300);
      expect(text(byClass(render(), 'speed__over')[0])).toContain('2 right of 2');
    });

    // M13 13.7a plan review P1-1: both drag resets, pinned before the card moves to its own module.
    it('Play again starts with no finger on the card, even one held at time up', () => {
      const { render } = mount();
      pointer(render(), 'Down', 100);
      pointer(render(), 'Move', 150);
      clock = 1_000 + SPEED_MS;
      press(render(), 'Play again');
      expect(offset(render())).toBe('0');
      pointer(render(), 'Down', 100, 2);
      pointer(render(), 'Move', 200, 2);
      pointer(render(), 'Up', 200, 2);
      expect(statuses(render())).toContain('✓ Right. gato means cat?');
    });

    it('an answer ignored by the 300 ms lock still ends the drag', () => {
      const { render } = mount();
      press(render(), 'True');
      clock += 100;
      pointer(render(), 'Down', 100);
      press(render(), 'True'); // within 300 ms: ignored, but the finger is let go
      clock += 400;
      pointer(render(), 'Up', 300);
      expect(cardText(render())).toBe('gato means cat');
    });

    it('each answer brings a new card element, so it slides in afresh', () => {
      const { render } = mount();
      const first = cardOf(render()).key;
      press(render(), 'True');
      expect(cardOf(render()).key).not.toBe(first);
    });

    it('under Reduce Motion the card still follows the finger, without tilt or spring', async () => {
      const { readFileSync } = (await import('node:fs' as string)) as {
        readFileSync: (path: URL, encoding: 'utf8') => string;
      };
      const css = readFileSync(new URL('../app.css', import.meta.url), 'utf8');
      const at = css.lastIndexOf(
        '@media (prefers-reduced-motion: reduce)',
        css.indexOf('.speed__card:not('),
      );
      const reduced = css
        .slice(css.indexOf('@media (prefers-reduced-motion: reduce)', at + 1))
        .split('\n}\n')[0];
      expect(reduced).toMatch(
        /\.speed__card \{\s*transform: translateX\(calc\(var\(--drag, 0\) \* 1px\)\);/,
      );
      expect(reduced).not.toContain('rotate');
      // In the round's column the bar keeps its 12 px height (Round's head row gives it flex: 1).
      expect(css).toMatch(/\.speed > \.round-progress \{\s*flex: none;/);
    });
  });
});
