import { options, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import { CUES, type Cue } from '../sound/sound';
import type { DayRecord, StoredCard } from '../storage/db';
import { tapCue, tapTile, type MatchStep, type Tile } from './matching';
import { answerCue, Round, RoundView } from './Round';
import { startSession } from './session';

// Acceptance, plan step 3 (cues in a round). request.md (M2 rules): "Any sound is off by
// default, has a Settings switch, and is never required to understand feedback"; the rounds'
// "answer feedback" is what the tones accompany. Names (answerCue, tapCue, Round's `sound`,
// RoundView's onPick(index, right) and onGrade), and which tap gets which cue: plan step 3.
// Web Audio is the external seam: AudioContext is stubbed with a recording fake.

// Saves always succeed, so a round can run to its end without IndexedDB.
vi.mock('./todayActions', async (importOriginal) => {
  const real = await importOriginal<typeof import('./todayActions')>();
  return { ...real, recordAnswer: vi.fn(async () => ({ ok: true })) };
});
// A pass-through spy, so one test can make a tap a miss or a match without a re-render.
vi.mock('./matching', async (importOriginal) => {
  const real = await importOriginal<typeof import('./matching')>();
  return { ...real, tapTile: vi.fn(real.tapTile) };
});

const card = (key: string): StoredCard => ({
  ...{ key, front: `front ${key}`, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
});
const CARDS = ['a', 'b', 'c', 'd'].map(card);
const [A, B, C] = CARDS;
const front = (c: StoredCard): Tile => ({ side: 'front', key: c.key });
const back = (c: StoredCard): Tile => ({ side: 'back', key: c.key });

describe('answerCue (plan step 3)', () => {
  // plan step 3: 'wrong' → 'wrong', else 'right' (slow, typo and right show the right-toned panel)
  it.each([
    ['wrong', 'wrong'],
    ['slow', 'right'],
    ['typo', 'right'],
    ['right', 'right'],
  ] as const)('%s → %s', (outcome, cue) => {
    expect(answerCue(outcome)).toBe(cue);
  });
});

describe('tapCue (plan step 3)', () => {
  const session = startSession(CARDS, {});
  const board: MatchStep = { board: CARDS.map((c) => c.key), matched: [] };
  /** Taps the tiles in turn with the real rules, giving each tap's cue. */
  const cues = (start: MatchStep, ...tiles: Tile[]) => {
    let step = start;
    return tiles.map((tile) => {
      const next = tapTile(step, session, CARDS, tile).step;
      const cue = tapCue(step, next);
      step = next;
      return cue;
    });
  };
  const after = (start: MatchStep, ...tiles: Tile[]) =>
    tiles.reduce((step, tile) => tapTile(step, session, CARDS, tile).step, start);
  // A board with A matched, then a miss (B against C's back): `missed` and last: 'miss' are set.
  const missedBoard = after(board, front(A), back(A), front(B), back(C));

  it('the missed board is what the cases below assume', () => {
    expect(missedBoard.matched).toEqual(['a']);
    expect(missedBoard.missed).toBeDefined();
    expect(missedBoard.last).toBe('miss');
  });

  // plan step 3: a selection, a deselection → none; a miss → 'wrong'; a new match → 'right'
  it('a selection plays nothing', () => {
    expect(cues(board, front(A))).toEqual([undefined]);
  });
  it('a deselection plays nothing', () => {
    expect(cues(board, front(A), front(A))).toEqual([undefined, undefined]);
  });
  it("a miss plays 'wrong'", () => {
    expect(cues(board, front(A), back(B))).toEqual([undefined, 'wrong']);
  });
  it("a match plays 'right'", () => {
    expect(cues(board, back(A), front(A))).toEqual([undefined, 'right']);
  });
  it("a second miss in a row plays 'wrong' again", () => {
    expect(cues(missedBoard, front(C), back(B))).toEqual([undefined, 'wrong']);
  });

  // plan step 3: "a tap on a matched tile while `missed` is still set" → none
  it('a tap on a matched tile while the miss still shows plays nothing', () => {
    expect(cues(missedBoard, front(A))).toEqual([undefined]);
    expect(cues(missedBoard, back(A))).toEqual([undefined]);
  });

  // plan step 3: after a miss, "select A then deselect A → none, select A then a same-side
  // tile → none, select A then a matched tile → none"
  it.each([
    ['deselect it', front(C)],
    ['tap a same-side tile', front(B)],
    ['tap a matched tile', back(A)],
  ])('after a miss: select a tile, then %s → nothing', (_, second) => {
    expect(cues(missedBoard, front(C), second)).toEqual([undefined, undefined]);
  });
});

// ---- Round wiring --------------------------------------------------------------------------

// Every oscillator frequency any fake context plays, in order, and how many contexts were made.
let played: number[] = [];
let contexts = 0;
class FakeAudioContext {
  state = 'running';
  currentTime = 0;
  destination = {};
  constructor() {
    contexts += 1;
  }
  resume = async () => {
    this.state = 'running';
  };
  createOscillator() {
    const frequency = {
      set value(v: number) {
        played.push(v);
      },
      setValueAtTime: (v: number) => void played.push(v),
    };
    return Object.assign(this.node(), { type: 'sine', frequency });
  }
  createGain() {
    const ramp = () => {};
    const gain = { value: 0, setValueAtTime: ramp, linearRampToValueAtTime: ramp };
    return Object.assign(this.node(), {
      gain: { ...gain, exponentialRampToValueAtTime: ramp, setTargetAtTime: ramp },
    });
  }
  private node() {
    return { connect: (to: unknown) => to, disconnect: () => {}, start: () => {}, stop: () => {} };
  }
}
/** The frequencies the given cues play, in turn: what `played` holds after them. */
const hz = (...cues: Cue[]) => cues.flatMap((cue) => CUES[cue].map((n) => n.hz));
const settle = async () => {
  for (let i = 0; i < 10; i += 1) await new Promise((r) => setTimeout(r, 0));
};

interface Captured {
  onPick: (index: number, right: boolean) => void;
  onSubmit: (text: string) => void;
  onAnswer: (outcome: Outcome) => void;
  onGrade: (outcome: Outcome) => void;
  matching?: { onTap: (tile: Tile) => void };
}
/** Renders Round once and returns the handlers it gave RoundView. */
const round = (
  game: 'choice' | 'typing' | 'flip' | 'matching',
  live: StoredCard[],
  sound: boolean | undefined,
  answered: string[] = [],
): Captured => {
  const day: DayRecord = {
    ...{ day: '2026-12-14', reviews: live.map((c) => c.key), newCards: [] },
    answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
  };
  // A pool of 4+ distinct backs plays multiple choice; an empty one plays flip cards.
  const pool = game === 'choice' ? CARDS.map((c) => c.back) : [];
  let captured: Captured | undefined;
  const previous = options.vnode;
  options.vnode = (vnode: VNode) => {
    if (vnode.type === RoundView) captured = vnode.props as unknown as Captured;
    previous?.(vnode);
  };
  try {
    renderToString(
      <Round day={day} live={live} pool={pool} game={game} onExit={() => {}} sound={sound} />,
    );
  } finally {
    options.vnode = previous;
  }
  if (!captured) throw new Error('RoundView was not rendered');
  return captured;
};

describe('Round plays cues with Sounds on (plan step 3)', () => {
  beforeEach(() => {
    played = [];
    contexts = 0;
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // plan step 3: at a choice pick, answerCue of that pick's outcome, inside the tap
  it.each([
    [true, 'right'],
    [false, 'wrong'],
  ] as const)('a choice pick that is right=%s plays %s at once', (right, cue) => {
    round('choice', [A, B], true).onPick(right ? 0 : 1, right);
    expect(played).toEqual(hz(cue));
  });

  // plan step 3: "Round's onAnswer (choice Next, typing Next) passes no cue"
  it('choice Next plays no second tone', async () => {
    const handlers = round('choice', [A, B], true);
    handlers.onPick(1, false);
    handlers.onAnswer('wrong');
    await settle();
    expect(played).toEqual(hz('wrong'));
  });

  // plan step 3: at a typed submit, answerCue(typed.result), inside the tap
  it.each([
    ['back a', 'right'],
    ['zzzzzz', 'wrong'],
  ] as const)('typing %j plays %s at once', (typed, cue) => {
    round('typing', [A, B], true).onSubmit(typed);
    expect(played).toEqual(hz(cue));
  });

  it('typing Next plays no second tone', async () => {
    const handlers = round('typing', [A, B], true);
    handlers.onSubmit('zzzzzz');
    handlers.onAnswer('wrong');
    await settle();
    expect(played).toEqual(hz('wrong'));
  });

  // plan step 3: a flip grade plays answerCue(outcome) inside answerOnce, before the save
  it.each([
    ['right', 'right'],
    ['wrong', 'wrong'],
  ] as const)('a flip grade of %s plays %s at once', (outcome, cue) => {
    round('flip', [A, B], true).onGrade(outcome);
    expect(played).toEqual(hz(cue));
  });

  // plan step 3: "a double tap ("Didn't know" then "Knew it") plays one tone"
  it('a fast double grade on a flip card plays one tone', async () => {
    const handlers = round('flip', [A, B], true);
    handlers.onGrade('wrong');
    handlers.onGrade('right');
    await settle();
    expect(played).toEqual(hz('wrong'));
  });

  // plan step 3: matching taps play tapCue(before, after) before the save
  it("a miss on the board plays 'wrong', and a matched-tile tap after it plays nothing", async () => {
    vi.mocked(tapTile).mockImplementationOnce((step) => ({
      step: { ...step, selected: undefined, last: 'miss', missed: [front(A), back(B)] },
      answer: { key: 'a', outcome: 'wrong' },
    }));
    const handlers = round('matching', CARDS, true);
    handlers.matching!.onTap(back(B));
    expect(played).toEqual(hz('wrong'));
    await settle();
    vi.mocked(tapTile).mockImplementationOnce((step) => ({ step }));
    handlers.matching!.onTap(front(A));
    await settle();
    expect(played).toEqual(hz('wrong'));
  });

  it("a match on the board plays 'right'", () => {
    vi.mocked(tapTile).mockImplementationOnce((step) => ({
      step: { ...step, selected: undefined, last: 'match', matched: [...step.matched, 'a'] },
      answer: { key: 'a', outcome: 'right' },
    }));
    round('matching', CARDS, true).matching!.onTap(back(A));
    expect(played).toEqual(hz('right'));
  });

  it('a selection on the board plays nothing', async () => {
    round('matching', CARDS, true).matching!.onTap(front(A));
    await settle();
    expect(played).toEqual([]);
  });

  // plan step 3: "`done` when an answer empties the round, on both paths"
  it("the round's last answer, at choice Next, plays 'done' after its own tone", async () => {
    const handlers = round('choice', [A], true);
    handlers.onPick(0, true);
    handlers.onAnswer('right');
    await settle();
    expect(played).toEqual(hz('right', 'done'));
  });

  it("the round's last answer, a flip grade, plays 'done' after its own tone", async () => {
    round('flip', [A], true).onGrade('wrong');
    await settle();
    // A wrong first answer is asked again at the end, so the round isn't empty yet.
    expect(played).toEqual(hz('wrong'));
    played = [];
    round('flip', [A], true).onGrade('right');
    await settle();
    expect(played).toEqual(hz('right', 'done'));
  });

  it("the round's last match on the last board plays 'done' after 'right'", async () => {
    // Only A is left to answer today; the board is topped up with the done cards.
    vi.mocked(tapTile).mockImplementationOnce((step) => ({
      step: { ...step, selected: undefined, last: 'match', matched: [...step.board] },
      answer: { key: 'a', outcome: 'right' },
    }));
    round('matching', CARDS, true, ['b', 'c', 'd']).matching!.onTap(back(A));
    await settle();
    expect(played).toEqual(hz('right', 'done'));
  });
});

describe('Round with Sounds off (plan step 3; request.md "off by default")', () => {
  beforeEach(() => {
    played = [];
    contexts = 0;
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([undefined, false])('sound=%s plays nothing, through to the round end', async (s) => {
    const choice = round('choice', [A], s);
    choice.onPick(0, true);
    choice.onAnswer('right');
    round('typing', [A], s).onSubmit('zzzzzz');
    round('flip', [A], s).onGrade('right');
    vi.mocked(tapTile).mockImplementationOnce((step) => ({
      step: { ...step, selected: undefined, last: 'miss', missed: [front(A), back(B)] },
      answer: { key: 'a', outcome: 'wrong' },
    }));
    round('matching', CARDS, s).matching!.onTap(back(B));
    await settle();
    expect(played).toEqual([]);
    expect(contexts).toBe(0);
  });
});
