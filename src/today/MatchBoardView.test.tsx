import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { MatchBoardView } from './MatchBoardView';
import { buttons, text } from './testVnodes';

// Sources: plan.md Step 4 (MatchBoardView({ fronts, backs, matched, selected, last, onTap, onNext });
// two columns of buttons, fronts | backs; aria-pressed when selected; matched → disabled, ✓ and
// hidden text "matched"; role="status" line; instructions; "Next board" when the board is done).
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
const html = (o: Partial<Props>) => renderToString(<MatchBoardView {...props(o)} />);
const tiles = (o: Partial<Props>) => buttons(MatchBoardView(props(o))).slice(0, 8);
const labels = (o: Partial<Props>) =>
  tiles(o)
    .map((b) => text(b).trim())
    .join(' ');
// Matched tiles are aria-disabled, not disabled, so focus stays put (code review round 1).
const locked = (b: { props: object }) =>
  (b.props as Record<string, unknown>)['aria-disabled'] === true;
const next = (o: Partial<Props>) =>
  buttons(MatchBoardView(props(o))).find((b) => /Next board|Continue/.test(text(b)));
const status = (o: Partial<Props>) => /role="status"[^>]*>([^<]*)</.exec(html(o))?.[1].trim();

describe('MatchBoardView', () => {
  // plan Step 4: fronts in board order, then backs in the order given; an empty status line;
  // the instructions; no Next before the board is done
  it('shows the fronts, then the backs, as enabled buttons', () => {
    expect(labels({})).toBe('gato perro búho zorro owl cat fox dog');
    expect(tiles({}).some(locked)).toBe(false);
    expect(html({})).toContain('Tap a word, then its match.');
    expect([status({}), next({})]).toEqual(['', undefined]);
  });

  // plan Step 4: a tap reports the tile (its side and card key)
  it.each([
    [0, { side: 'front', key: 'a' }],
    [7, { side: 'back', key: 'b' }],
  ])('tile %i calls onTap with %j', (i, want) => {
    const onTap = vi.fn();
    tiles({ onTap })[i].props.onClick?.();
    expect(onTap.mock.calls).toEqual([[want]]);
  });

  // plan Step 4: "each aria-pressed when selected"
  it('marks only the selected tile pressed', () => {
    const page = html({ selected: { side: 'back', key: 'a' } });
    expect(page.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(page).toMatch(/<button[^>]*aria-pressed="true"[^>]*>\s*cat/);
  });

  // plan Step 4: matched tiles are "disabled and marked ✓ (hidden text "matched")"
  it('disables and marks both tiles of a matched card', () => {
    const marks = tiles({ matched: ['a'] }).map((b) => `${+text(b).includes('✓')}${+locked(b)}`);
    // gato perro búho zorro | owl cat fox dog: ✓ and disabled on gato and cat only
    expect(marks.join(' ')).toBe('11 00 00 00 00 11 00 00');
    expect(html({ matched: ['a'] })).toMatch(/class="visually-hidden"[^>]*>[^<]*matched/);
  });

  // plan Step 4: 'A role="status" line: empty, "Matched!" after a match, "Not a pair — try again"
  // after a miss'
  it.each([
    [undefined, ''],
    ['match', 'Matched!'],
    ['miss', 'Not a pair — try again'],
  ] as const)('last %s → status "%s"', (last, line) => {
    expect(status({ last })).toBe(line);
  });

  // plan Step 4: "Next board" (or "Continue") appears when the board is done
  it('offers Next board only once every pair is matched', () => {
    expect(next({ matched: ['a', 'b', 'c'] })).toBeUndefined();
    const onNext = vi.fn();
    next({ matched: ['d', 'c', 'b', 'a'], onNext })?.props.onClick?.();
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
