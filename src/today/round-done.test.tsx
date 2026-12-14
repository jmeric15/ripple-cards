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
const tiles = (page: string) =>
  [...(elements(page, 'round-summary')[0] ?? '').matchAll(/<li\b[^>]*>[\s\S]*?<\/li>/g)].map(
    ([li]) => li,
  );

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

describe('RoundDone summary tiles (plan.md:42-46)', () => {
  // plan.md:43-44 "{cards} cards" (1 → "1 card"), pct = round((cards − missed) / cards × 100)
  it.each([
    [6, 1, '6 cards', '83% right first time'],
    [1, 1, '1 card', '0% right first time'],
    [3, 1, '3 cards', '67% right first time'],
    [2, 0, '2 cards', '100% right first time'],
  ])('%i cards, %i missed → "%s", "%s"', (cards, missed, count, pct) => {
    const page = render(cards, missed);
    expect(elements(page, 'round-summary')[0]).toMatch(/^<ul\b/);
    const found = tiles(page).map(shown);
    expect(found).toHaveLength(3);
    expect(found.slice(0, 2)).toEqual([count, pct]);
  });

  // plan.md:44-46 the time tile from formatElapsed, frozen at mount: Date.now() − startedAt
  // (its wording around the time — plan.md:52 "Time 2 min 05 s" — is Unsettled).
  it('the third tile shows the time since startedAt', () => {
    expect(shown(tiles(render(6, 1, 125_000))[2])).toMatch(/2 min 0?5 s/);
  });

  // plan.md:47-48 each tile "style --i" for the stagger, as matching's slots
  it('each tile carries its index as --i', () => {
    const found = tiles(render(3, 0));
    expect(found).toHaveLength(3);
    found.forEach((tile, i) => expect(tile).toMatch(new RegExp(`--i:\\s*${i}\\b`)));
  });

  // plan.md:50 "a round opened with nothing pending (cards 0) shows no tiles"
  it('shows no tiles for 0 cards', () => {
    expect(tiles(render(0, 0))).toEqual([]);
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
