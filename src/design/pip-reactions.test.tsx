import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { Pip, type PipPose } from './Pip';
import { decls, keyframes, parse } from './testReading';

// Acceptance for M2 PR 13 step 3 (plan.md:54-59): `animate` plays the pose's own reaction.
// request.md:128 "a nod on a right answer, an encouraging look on a wrong one. A still pose under
// Reduce Motion". Transform-only keyframes and reduced-motion rules: motion-rules.test.ts.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = (read('./base.css') + read('../app.css')).replace(/\/\*[\s\S]*?\*\//g, '');
const svgClasses = (pose: PipPose, animate?: boolean) =>
  (
    /<svg\b[^>]*\sclass="([^"]*)"/.exec(
      renderToString(<Pip pose={pose} animate={animate} />),
    )?.[1] ?? ''
  )
    .split(/\s+/)
    .filter((c) => c.startsWith('pip--'));

// plan.md:55-57: cheering → existing bounce, proud → nod, encouraging → tilt.
const REACTIONS = [
  ['cheering', 'pip--bounce'],
  ['proud', 'pip--nod'],
  ['encouraging', 'pip--tilt'],
] as const;

describe("Pip's reactions", () => {
  it.each(REACTIONS)('%s plays %s only with animate', (pose, reaction) => {
    expect(svgClasses(pose, true)).toEqual([reaction]);
    expect(svgClasses(pose)).toEqual([]);
  });

  // plan.md:56-57 nod and tilt rotate "about the bottom centre", with an explicit
  // `transform-origin: 50% 100%`, and run keyframes that exist.
  it.each(['pip--nod', 'pip--tilt'])('.%s turns about 50% 100% with real keyframes', (cls) => {
    const own = decls(parse(css), (s) => s === `.${cls}`);
    const origin = own.filter(([p]) => p === 'transform-origin').map(([, v]) => v);
    expect(origin).toContain('50% 100%');
    const animation = own.find(([p]) => p === 'animation' || p === 'animation-name')?.[1] ?? '';
    expect([...keyframes(css).keys()].some((name) => animation.split(/\s+/).includes(name))).toBe(
      true,
    );
  });

  // plan.md:59 "README's mention of Pip's hop gains the round reactions".
  it('README describes the nod on a right answer and the look on a wrong one', () => {
    const readme = read('../../README.md');
    expect(readme).toMatch(/\bnod/i);
    expect(readme).toMatch(/tilt|encourag/i);
  });
});
