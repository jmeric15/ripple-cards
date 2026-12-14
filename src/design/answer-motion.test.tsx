import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { ChoiceCardView } from '../today/ChoiceCardView';
import { MatchBoardView } from '../today/MatchBoardView';
import { decls, keyframes, parse, splitReducedMotion } from './testReading';

// Sources: request.md:99 (plan item: motion primitives incl. pop/shake); request.md:81 (transform
// and opacity only; a still alternative under Reduce Motion); request.md:65 ("smooth and
// satisfying" answer feedback); plan.md Step 2 (which elements get motion-pop / motion-shake).

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const css = readFileSync(new URL('./base.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

const BASE = { tags: [], archived: false, createdAt: 1 };
const card = (key: string, front: string, back: string): StoredCard => ({
  ...BASE,
  ...{ key, front, back },
});
const classesOf = (html: string): string[][] =>
  [...html.matchAll(/<button[^>]*class="([^"]*)"/g)].map(([, c]) => c.split(/\s+/));
const has = (cls: string) => (classes: string[]) => classes.includes(cls);

describe('answer motion: multiple choice', () => {
  const OPTIONS = ['dog', 'cat', 'owl', 'fox'];
  const options = (picked: number) =>
    classesOf(
      renderToString(
        <ChoiceCardView
          card={card('k', 'gato', 'cat')}
          options={OPTIONS}
          answer={1}
          picked={picked}
          onPick={() => {}}
          onNext={() => {}}
        />,
      ),
    ).slice(0, 4);

  // plan.md Step 2: right option pops; the others stay still
  it('pops the right option after a right pick, and nothing shakes', () => {
    const opts = options(1);
    expect(opts.map(has('motion-pop'))).toEqual([false, true, false, false]);
    expect(opts.map(has('motion-shake'))).toEqual([false, false, false, false]);
  });

  // plan.md Step 2 (R1-5): on a wrong pick the right option pops while the picked one shakes
  it('shakes the picked wrong option and pops the right one; unpicked options neither', () => {
    const opts = options(3);
    expect(opts.map(has('motion-pop'))).toEqual([false, true, false, false]);
    expect(opts.map(has('motion-shake'))).toEqual([false, false, false, true]);
  });

  it('has no motion class before a pick', () => {
    const html = renderToString(
      <ChoiceCardView
        card={card('k', 'gato', 'cat')}
        options={OPTIONS}
        answer={1}
        onPick={() => {}}
        onNext={() => {}}
      />,
    );
    expect(html).not.toMatch(/motion-(pop|shake)/);
  });
});

describe('answer motion: matching', () => {
  // plan.md Step 2: a tile gets motion-pop with match__tile--done
  it('pops exactly the done tiles', () => {
    const [A, B] = [card('a', 'gato', 'cat'), card('b', 'perro', 'dog')];
    const tiles = classesOf(
      renderToString(
        <MatchBoardView
          fronts={[A, B]}
          backs={[B, A]}
          matched={['a']}
          onTap={() => {}}
          onNext={() => {}}
          nextLabel="Next board"
        />,
      ),
    ).slice(0, 4);
    // gato perro | dog cat: done on gato and cat
    expect(tiles.map(has('match__tile--done'))).toEqual([true, false, false, true]);
    expect(tiles.map(has('motion-pop'))).toEqual([true, false, false, true]);
  });
});

describe('answer motion: the stylesheet', () => {
  // Read inside each test so the component tests above still run if a helper is missing.

  // request.md:81 "Animate only transform and opacity"
  it.each(['motion-pop', 'motion-shake'])(
    '@keyframes %s animates only transform/opacity',
    (name) => {
      const props: string[] = keyframes(css).get(name) ?? [];
      expect(props.length).toBeGreaterThan(0);
      expect(props.filter((p) => p !== 'transform' && p !== 'opacity')).toEqual([]);
    },
  );

  it.each(['motion-pop', 'motion-shake'])('.%s runs its own @keyframes', (name) => {
    const anim = decls(parse(splitReducedMotion(css).outside), (s) => s === `.${name}`)
      .filter(([p]) => p === 'animation' || p === 'animation-name')
      .map(([, v]) => v);
    expect(anim.some((v) => new RegExp(`(^|\\s)${name}(\\s|$)`).test(v))).toBe(true);
  });

  // request.md:81 "Respect Reduce Motion everywhere, with a still alternative"
  it.each(['motion-pop', 'motion-shake'])('.%s is off under Reduce Motion', (name) => {
    const still = decls(parse(splitReducedMotion(css).reduced), (s) => s === `.${name}`)
      .filter(([p]) => p === 'animation' || p === 'animation-name')
      .map(([, v]) => v);
    expect(still).toContain('none');
  });
});
