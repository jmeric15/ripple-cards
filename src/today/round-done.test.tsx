import { renderToString } from 'preact-render-to-string';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { elements, shown } from './fixtures';
import { formatElapsed, RoundDone } from './Round';

// Acceptance, plan.md:40-52 (Step 2): RoundDone({ cards, missed, startedAt, onExit }) in Round.tsx,
// with Pip's entrance, ul.round-summary tiles (count, accuracy, time) and "Back to today" pinned in
// .round-actions. Request: audit item 14 "A round summary with the count, accuracy and time, plus
// Pip's entrance" (request.md:131).
const NOW = Date.UTC(2026, 2, 10, 9);
afterEach(() => vi.useRealTimers());

const render = (cards: number, missed: number, elapsed = 0) => {
  vi.useFakeTimers({ now: NOW });
  return renderToString(
    <RoundDone cards={cards} missed={missed} startedAt={NOW - elapsed} onExit={() => {}} />,
  );
};

describe('formatElapsed (plan.md:44-46)', () => {
  // plan.md:45-46 "whole seconds floored, '45 s' under a minute, else '2 min 5 s'; negative → '0 s'"
  it.each([
    [0, '0 s'],
    [999, '0 s'],
    [45_000, '45 s'],
    [59_999, '59 s'],
    [60_000, '1 min 0 s'],
    [125_000, '2 min 5 s'],
    [-5_000, '0 s'],
  ])('%i ms → "%s"', (ms, want) => {
    expect(formatElapsed(ms)).toBe(want);
  });
});

// M7 T2.3a: the summary tiles became the round result: "R / N" right first time, then the time
// as a muted line (kept: removing it wasn't asked), then the wins tiles.
describe('RoundDone result (plan.md:42-46; M7 T2.3a)', () => {
  // R = cards − missed, of the cards the session answered
  it.each([
    [6, 1, '5 / 6'],
    [1, 1, '0 / 1'],
    [3, 1, '2 / 3'],
    [2, 0, '2 / 2'],
  ])('%i cards, %i missed → "%s right first time"', (cards, missed, score) => {
    const result = elements(render(cards, missed), 'round-result')[0];
    expect(shown(elements(result, 'round-result__score')[0])).toBe(score);
    expect(shown(result)).toContain('right first time');
  });

  // plan.md:44-46 the time from formatElapsed, frozen at mount: Date.now() − startedAt
  it('says how long the round took', () => {
    expect(shown(elements(render(6, 1, 125_000), 'round-result')[0])).toContain('in 2 min 5 s');
  });

  // plan.md:50 "a round opened with nothing pending (cards 0) shows no tiles"
  // Every answer wrong and nothing met or levelled up: no wins, so no empty list either.
  it('shows no wins list when nothing was won', () => {
    expect(elements(render(3, 3), 'round-wins')).toEqual([]);
  });

  it('shows no result for 0 cards', () => {
    expect(elements(render(0, 0), 'round-result')).toEqual([]);
  });
});

describe('RoundDone layout (plan.md:41-43, 48-49)', () => {
  // plan.md:41-42 "Pip cheering 96 with `animate`", h2 "Round done" (data-focus=done kept)
  it("Pip enters cheering and the heading keeps Round done's focus target", () => {
    const page = render(6, 1);
    expect(page).toContain('aria-label="Pip the brain, cheering"');
    expect(page).toMatch(/class="[^"]*\bpip--bounce\b/);
    expect(page).toMatch(/<h2\b[^>]*data-focus="done"[^>]*>\s*Round done\s*<\/h2>/);
  });

  // plan.md:48-49 "'Back to today' moves into `.round-actions` (pinned bottom, btn--block)"
  it('"Back to today" is a btn--block inside .round-actions', () => {
    const actions = elements(render(6, 1), 'round-actions');
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatch(/<button\b[^>]*class="[^"]*\bbtn--block\b[^>]*>\s*Back to today/);
  });
});
