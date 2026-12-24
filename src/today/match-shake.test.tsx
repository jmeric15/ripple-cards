import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { contrast } from '../design/contrast';
import { decls, parse, splitReducedMotion } from '../design/testReading';
import { palette } from '../design/tokens';
import type { StoredCard } from '../storage/db';
import { stylesheets } from './fixtures';
import { MatchBoardView } from './MatchBoardView';
import type { MatchStep, Tile } from './matching';
import { RoundView } from './Round';
import type { Session } from './session';
import { buttons, text } from './testVnodes';

// Sources: request.md:108 ("12 matching polish (miss shake, stagger)"); request.md:81 ("Respect
// Reduce Motion everywhere ... Dark mode is designed"); request.md:82 (contrast kept);
// plan.md:32-38 (step 2: MatchBoardView takes `missed?: Tile[]`; Round passes
// `missed={matching.step.missed}`; a tile whose side AND key are in `missed` gets
// `match__tile--miss motion-shake`; danger on danger-soft as a wrong choice option; the status line
// still says "Not a pair — try again"; a done tile keeps `--done motion-pop`); plan.md:54-56,
// 59-61 (step 5 asks: exactly the missed tiles; RoundView wiring; danger colours; contrast pairs).
// Board and RoundView set-ups copied from MatchBoardView.test.tsx and RoundMatching.test.tsx.

const card = (key: string, front: string, back: string): StoredCard => ({
  ...{ key, front, back, tags: [], archived: false, createdAt: 1 },
});
const [A, B, C, D] = [
  card('a', 'gato', 'cat'),
  card('b', 'perro', 'dog'),
  card('c', 'búho', 'owl'),
  card('d', 'zorro', 'fox'),
];
type Props = Parameters<typeof MatchBoardView>[0];
const props = (overrides: Partial<Props>): Props => ({
  ...{ fronts: [A, B, C, D], backs: [C, A, D, B], matched: [] },
  ...{ onTap: () => {}, onNext: () => {}, nextLabel: 'Next board', ...overrides },
});
const classOf = (b: { props: object }) =>
  String((b.props as Record<string, unknown>).class ?? '').split(/\s+/);
// Tiles in order: gato perro búho zorro | owl cat fox dog.
const tiles = (o: Partial<Props>) => buttons(MatchBoardView(props(o))).slice(0, 8);
const labelsWith = (o: Partial<Props>, cls: string) =>
  tiles(o)
    .filter((b) => classOf(b).includes(cls))
    .map((b) => text(b).replace('✓', '').replace('(matched)', '').trim());
const MISSED: Tile[] = [
  { side: 'front', key: 'a' },
  { side: 'back', key: 'b' },
];

describe('MatchBoardView marks the missed tiles (plan.md:32-38, 54-55)', () => {
  // plan.md:54-55 "marks exactly the missed tiles (front-a + back-b; not back-a or front-b)";
  // plan.md:34-35 "by side and key: the same key is in both columns"
  it.each(['match__tile--miss', 'motion-shake'])('puts %s on front-a and back-b only', (cls) => {
    expect(labelsWith({ missed: MISSED, last: 'miss' }, cls)).toEqual(['gato', 'dog']);
  });

  // plan.md:33-34 only tiles in `missed` shake: none without it
  it('shakes no tile when nothing missed', () => {
    expect(labelsWith({ last: 'miss' }, 'motion-shake')).toEqual([]);
    expect(labelsWith({ last: 'miss' }, 'match__tile--miss')).toEqual([]);
  });

  // plan.md:36-37 "colour isn't alone: the status line says "Not a pair — try again""
  it('still says "Not a pair — try again" beside the shake', () => {
    const page = renderToString(<MatchBoardView {...props({ missed: MISSED, last: 'miss' })} />);
    expect(page).toMatch(/role="status"[^>]*>\s*Not a pair — try again/);
  });

  // plan.md:37-38 "A done tile keeps `--done motion-pop`"
  it('keeps a done tile popped and green, not shaking', () => {
    const o = { matched: ['c'], missed: MISSED, last: 'miss' as const };
    expect(labelsWith(o, 'match__tile--done')).toEqual(['búho', 'owl']);
    expect(labelsWith(o, 'motion-pop')).toEqual(['búho', 'owl']);
    expect(labelsWith(o, 'motion-shake')).toEqual(['gato', 'dog']);
  });
});

// plan.md:33 "Round passes `missed={matching.step.missed}`"; plan.md:55-56 "a RoundView-level
// render with a step carrying `missed` shows the shake (wiring)"
describe('RoundView passes the missed tiles to the board (plan.md:33, 55-56)', () => {
  const rcard = (key: string): StoredCard => ({
    ...{ key, front: `front-${key}`, back: `back-${key}` },
    ...{ tags: [], archived: false, createdAt: 1 },
  });
  const session: Session = {
    pending: ['d', 'e'].map((k) => ({ card: rcard(k), reask: false })),
    missed: 0,
  };
  const step: MatchStep = {
    ...{ board: ['d', 'a', 'b', 'c'], matched: [], last: 'miss' },
    missed: [
      { side: 'front', key: 'd' },
      { side: 'back', key: 'a' },
    ],
  };
  type RoundProps = Parameters<typeof RoundView>[0];
  const roundProps: RoundProps = {
    ...{ session, dayKey: '2026-03-10', pool: ['back-a', 'back-b'], game: 'matching', total: 5 },
    started: { at: 0, cards: 0 },
    ...{ step: { revealed: false }, onReveal: () => {}, onPick: () => {} },
    ...{
      onSubmit: () => {},
      onPlace: () => {},
      onRemove: () => {},
      onCheck: () => {},
      onAnswer: () => {},
      onGrade: () => {},
      onExit: () => {},
    },
    matching: {
      ...{ step, cards: 'abcde'.split('').map(rcard), onTap: () => {}, onNext() {} },
      nextLabel: 'Next board',
    },
  };

  it('shakes front-d and back-a', () => {
    const page = renderToString(<RoundView {...roundProps} />);
    const shaking = [...page.matchAll(/<button\b[^>]*class="([^"]*)"[^>]*>([^<]*)/g)]
      .filter(([, cls]) => cls.split(/\s+/).includes('motion-shake'))
      .map(([, , label]) => label.trim());
    expect(shaking).toEqual(['front-d', 'back-a']);
  });
});

describe('.match__tile--miss colours (plan.md:35-36, 59-60)', () => {
  const app = parse(splitReducedMotion(stylesheets()).outside);
  const last = (property: string) =>
    decls(app, (s) => s === '.match__tile--miss' || s.endsWith('.match__tile--miss'))
      .filter(([p]) => p === property)
      .map(([, v]) => v)
      .at(-1);

  // plan.md:35-36 "Danger border/text/tint (danger on danger-soft, as a wrong choice option)";
  // .choice__option--wrong uses these three declarations in app.css
  it.each([
    ['border-color', 'var(--color-danger)'],
    ['background', 'var(--color-danger-soft)'],
    ['color', 'var(--color-danger)'],
  ])('sets %s: %s', (property, value) => {
    expect(last(property)).toBe(value);
  });
});

// plan.md:60-61 "tokens.test gains danger on dangerSoft and success on successSoft ≥4.5:1 in both
// themes"; request.md:82 contrast kept. WCAG 2.2 SC 1.4.3: normal text needs 4.5:1. These pass on
// HEAD (the colours exist since PR 10): a guard, not a red test.
describe('feedback text on its tint (plan.md:60-61)', () => {
  it.each(
    (['light', 'dark'] as const).flatMap((theme) =>
      (
        [
          ['danger', 'dangerSoft'],
          ['success', 'successSoft'],
        ] as const
      ).map(([fg, bg]) => [theme, fg, bg] as const),
    ),
  )('%s: %s on %s is at least 4.5:1', (theme, fg, bg) => {
    expect(contrast(palette[theme][fg], palette[theme][bg])).toBeGreaterThanOrEqual(4.5);
  });
});
