import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { oneAtATime, Round, RoundView, submitAnswer } from './Round';
import type { Session } from './session';
import { buttons, text } from './testVnodes';

// Sources: plan.md Step 1 (submitAnswer, oneAtATime, RoundView, FlipRound and the test list);
// request.md "A card missed in a session is re-asked once at the end of that session, but this
// doesn't change its schedule".
const NOW = Date.UTC(2026, 2, 10, 9);
const DAY_KEY = '2026-03-10';
const card = (key: string): StoredCard => ({
  ...{ key, front: `front-${key}`, back: `back-${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const [A, B] = [card('a'), card('b')];
const DAY: DayRecord = { day: DAY_KEY, reviews: ['a'], newCards: ['b'], answered: {} };
const session = (...items: [StoredCard, boolean][]): Session => ({
  pending: items.map(([c, reask]) => ({ card: c, reask })),
  missed: 0,
});
const okSave = () => vi.fn(async () => ({ ok: true as const, day: DAY }));

describe('submitAnswer', () => {
  // plan Step 1: "when `record`, awaits save(dayKey, headKey, outcome, now)"; otherwise the next
  // session; a first-pass miss is re-asked at the end (request.md)
  it.each([
    ['right', session([B, false])],
    ['wrong', { ...session([B, false], [A, true]), missed: 1 }],
  ] as const)('saves a first-pass %s answer and moves on', async (outcome, next) => {
    const save = okSave();
    const result = await submitAnswer(session([A, false], [B, false]), outcome, DAY_KEY, NOW, save);
    // M13 13.3: save also gets the wrong pick (`picked`), here none.
    expect(save.mock.calls).toEqual([[DAY_KEY, 'a', outcome, NOW, undefined]]);
    expect(result.session).toEqual(next);
    expect(result.error).toBeUndefined();
  });

  // plan Step 1: "Never calls `save` for a re-ask"; request.md: a re-ask doesn't change the schedule
  it.each(['right', 'wrong'] as const)('does not save a re-asked card answered %s', async (o) => {
    const save = okSave();
    const result = await submitAnswer(session([A, true]), o, DAY_KEY, NOW, save);
    expect(save).not.toHaveBeenCalled();
    expect(result.session).toEqual({ pending: [], missed: 0 });
  });

  // plan Step 1: on { ok: false } "returns the *unchanged* session and the message (the card
  // stays current so the user can retry)"
  it('keeps the card current and returns the message when the save fails', async () => {
    const before = session([A, false], [B, false]);
    const save = vi.fn(async () => ({ ok: false as const, message: 'Could not save: disk full' }));
    const result = await submitAnswer(before, 'wrong', DAY_KEY, NOW, save);
    expect(result).toEqual({ session: before, error: 'Could not save: disk full' });
  });
});

describe('oneAtATime', () => {
  // plan Step 1: "a call while one is still pending is ignored (returns undefined)"; "a call after
  // it settles runs"
  it('ignores a call while one is pending, and runs one after it settles', async () => {
    let settle!: (value: string) => void;
    const fn = vi.fn<(outcome: string) => Promise<string>>(
      () => new Promise((resolve) => (settle = resolve)),
    );
    const guarded = oneAtATime(fn);
    const running = guarded('right');
    expect(await guarded('wrong')).toBeUndefined();
    expect(fn.mock.calls).toEqual([['right']]);
    settle('saved');
    await running;
    void guarded('wrong');
    expect(fn.mock.calls).toEqual([['right'], ['wrong']]);
  });

  // plan Step 1: a call after it settles runs, "also after a rejection"
  it('runs a call after the pending one rejects', async () => {
    const fn = vi.fn<(outcome: string) => Promise<string>>();
    fn.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce('ok');
    const guarded = oneAtATime(fn);
    await Promise.resolve(guarded('right')).catch(() => undefined);
    await guarded('wrong');
    expect(fn.mock.calls).toEqual([['right'], ['wrong']]);
  });
});

// Two backs: too few for multiple choice, so these rounds are flip cards.
const TWO_BACKS = ['back-a', 'back-b'];
type Props = Parameters<typeof RoundView>[0];
const props = (overrides: Partial<Props>): Props => ({
  session: session([A, false], [B, false]),
  dayKey: DAY.day,
  pool: TWO_BACKS,
  game: 'choice',
  total: 2,
  started: { at: 0, cards: 0 },
  step: { revealed: false },
  onReveal: () => {},
  onPick: () => {},
  onSubmit: () => {},
  onAnswer: () => {},
  onGrade: () => {},
  onExit: () => {},
  ...overrides,
});
const html = (overrides: Partial<Props>) => renderToString(<RoundView {...props(overrides)} />);
const shown = (markup: string) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

const click = (overrides: Partial<Props>, label: RegExp) => {
  const button = buttons(RoundView(props(overrides))).find((b) => label.test(text(b)));
  if (!button) throw new Error(`no button labelled ${label}`);
  button.props.onClick?.();
};

describe('RoundView', () => {
  // plan Step 1: a "n left" line (pending count, re-asks included) and FlipCardView for the head
  it.each([
    ['two first-pass cards', session([A, false], [B, false]), '2 left'],
    ['a card plus its re-ask', session([B, false], [A, true]), '2 left'],
    ['one re-ask', session([B, true]), '1 left'],
  ])('shows the head card and the count left: %s', (_, s, left) => {
    const page = shown(html({ session: s }));
    expect(page).toContain(left);
    expect(page).toContain(s.pending[0].card.front);
    expect(page).toContain('Show answer');
    expect(page).not.toContain('Round done');
  });

  // plan Step 1: "an error card (role="alert") above the card when `error` is set"
  it('shows the error above the card, and no alert without one', () => {
    const page = html({ error: 'Could not save: disk full' });
    expect(page).toMatch(/role="alert"[^>]*>[\s\S]*Could not save: disk full/);
    expect(page.indexOf('role="alert"')).toBeLessThan(page.indexOf('front-a'));
    expect(html({})).not.toContain('role="alert"');
  });

  // plan Step 1: when `pending` is empty, "Round done" with Pip cheering and a "Back to today" button
  it('shows Round done with Pip cheering and Back to today when nothing is pending', () => {
    const page = html({ session: { pending: [], missed: 0 } });
    expect(page).toContain('aria-label="Pip the brain, cheering"');
    expect(shown(page)).toContain('Round done');
    expect(shown(page)).toContain('Back to today');
    expect(shown(page)).not.toContain('Show answer');
  });

  // M2 PR 14: Round done sums up this session, from `started` and the session's own miss count,
  // not from the round's total (a resumed round has fewer cards left than it holds).
  it('sums up the cards this session started with and the ones it missed', () => {
    const page = shown(
      html({
        session: { pending: [], missed: 1 },
        total: 8,
        started: { at: Date.now(), cards: 3 },
      }),
    );
    // M7 T2.3a: the count and accuracy read as one score.
    expect(shown(page)).toMatch(/2 \/ 3\s*right first time/);
  });

  // plan Step 1: "Back to today" leaves the round; the ghost "Stop" button exits mid-round
  it.each<[string, Partial<Props>, RegExp]>([
    ['Back to today', { session: { pending: [], missed: 0 } }, /Back to today/],
    ['Stop', {}, /Stop/],
  ])('%s calls onExit', (_, overrides, label) => {
    const onExit = vi.fn();
    click({ ...overrides, onExit }, label);
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});

describe('Round', () => {
  // plan Step 1: the session is startSession(live, day.answered), so a half-done day resumes
  it('starts at the first card not yet answered today', () => {
    const day = { ...DAY, answered: { a: 'right' as const } };
    const page = shown(
      renderToString(
        <Round day={day} live={[A, B]} pool={TWO_BACKS} game="choice" onExit={() => {}} />,
      ),
    );
    expect(page).toContain('front-b');
    expect(page).not.toContain('front-a');
    expect(page).toContain('1 left');
  });
});
