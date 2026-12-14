import { afterEach, describe, expect, it, vi } from 'vitest';
import { CUES, PEAK_GAIN, playCue, type Cue } from './sound';

// Acceptance, plan step 1 (tone engine). request.md (M2 rules): "Any sound is off by default, has
// a Settings switch, and is never required to understand feedback"; "Add no heavy dependency";
// "work offline" (tones made in code, no files). Names, PEAK_GAIN 0.15, sine, the 10 ms rise, the
// resume rule and the no-context rule: plan step 1. Web Audio is the external seam, so a
// recording fake stands in for the AudioContext. Pitches are not pinned (unsettled).

interface ParamEvent {
  value: number;
  time?: number;
}
interface FakeNode {
  kind: 'osc' | 'gain';
  type?: string;
  hz?: number;
  log: ParamEvent[];
  starts: number[];
  stops: number[];
  outs: unknown[];
  [more: string]: unknown;
}

/** A recording AudioParam: every value it is set or ramped to, with its time. */
const param = (log: ParamEvent[], onValue?: (v: number) => void) => {
  const at = (value: number, time?: number) => {
    log.push({ value, time });
    onValue?.(value);
  };
  return {
    set value(v: number) {
      at(v);
    },
    get value() {
      return log.at(-1)?.value ?? 0;
    },
    setValueAtTime: at,
    linearRampToValueAtTime: at,
    exponentialRampToValueAtTime: at,
    setTargetAtTime: at,
    cancelScheduledValues: () => {},
  };
};

/** A recording AudioContext with a given state and clock. */
function fakeContext(state = 'running', currentTime = 5) {
  const nodes: FakeNode[] = [];
  const destination = { kind: 'destination' };
  const node = (kind: FakeNode['kind']): FakeNode => {
    const n: FakeNode = { kind, log: [], starts: [], stops: [], outs: [] };
    n.connect = (to: unknown) => {
      n.outs.push(to);
      return to;
    };
    n.disconnect = () => {};
    n.start = (t = 0) => void n.starts.push(t);
    n.stop = (t = 0) => void n.stops.push(t);
    nodes.push(n);
    return n;
  };
  const ctx = {
    state,
    currentTime,
    destination,
    resume: vi.fn(async () => {
      ctx.state = 'running';
    }),
    createOscillator() {
      const n = node('osc');
      n.type = 'sine';
      n.frequency = param([], (v) => (n.hz = v));
      n.detune = param([]);
      return n;
    },
    createGain() {
      const n = node('gain');
      n.gain = param(n.log);
      return n;
    },
  };
  return { ctx, nodes, destination };
}
type Ctx = ReturnType<typeof fakeContext>['ctx'];

// In case the nodes are built with `new OscillatorNode(ctx, …)` rather than the factories.
const NODE_CTORS = {
  OscillatorNode: function (ctx: Ctx, o: { frequency?: number; type?: string } = {}) {
    const osc = ctx.createOscillator();
    if (o.type) osc.type = o.type;
    if (o.frequency !== undefined) (osc.frequency as { value: number }).value = o.frequency;
    return osc;
  },
  GainNode: function (ctx: Ctx, o: { gain?: number } = {}) {
    const g = ctx.createGain();
    if (o.gain !== undefined) (g.gain as { value: number }).value = o.gain;
    return g;
  },
};
const stubNodes = () =>
  Object.entries(NODE_CTORS).forEach(([name, ctor]) => vi.stubGlobal(name, ctor));
stubNodes();

const oscs = (nodes: FakeNode[]) => nodes.filter((n) => n.kind === 'osc');
const gains = (nodes: FakeNode[]) => nodes.filter((n) => n.kind === 'gain');
const T0 = 5;
const ALL: Cue[] = ['right', 'wrong', 'done'];

describe('CUES (plan step 1)', () => {
  // plan step 1: right "two rising notes", wrong "two low falling notes", done "three rising notes"
  it.each([
    ['right', 2, 'rising'],
    ['wrong', 2, 'falling'],
    ['done', 3, 'rising'],
  ] as const)('%s has %i %s notes', (cue, count, direction) => {
    const hz = CUES[cue].map((n) => n.hz);
    expect(hz).toHaveLength(count);
    const steps = hz.slice(1).map((h, i) => h - hz[i]);
    expect(steps.every((s) => (direction === 'rising' ? s > 0 : s < 0))).toBe(true);
  });

  // plan step 1: done "follows the last answer's cue rather than clashing"; its test list:
  // "`done` starts after `right` ends"
  // Code review 17a: a last re-ask graded wrong plays 'wrong' then 'done' straight after.
  it("done's first note starts after wrong's last note ends", () => {
    const wrongEnd = Math.max(...CUES.wrong.map((n) => n.at + n.seconds));
    expect(Math.min(...CUES.done.map((n) => n.at))).toBeGreaterThanOrEqual(wrongEnd - 1e-9);
  });

  it("done's first note starts after right's last note ends", () => {
    const rightEnd = Math.max(...CUES.right.map((n) => n.at + n.seconds));
    const doneStart = Math.min(...CUES.done.map((n) => n.at));
    expect(doneStart).toBeGreaterThanOrEqual(rightEnd - 1e-9);
  });

  // plan step 1: PEAK_GAIN (0.15)
  it('PEAK_GAIN is 0.15', () => {
    expect(PEAK_GAIN).toBeCloseTo(0.15, 10);
  });
});

describe('playCue (plan step 1)', () => {
  // plan step 1: one sine OscillatorNode per note; start(t0+at), stop(t0+at+seconds)
  it.each(ALL)('%s schedules one sine oscillator per note at its time', (cue) => {
    const { ctx, nodes } = fakeContext('running', T0);
    playCue(cue, ctx as unknown as AudioContext);
    const played = oscs(nodes);
    expect(played).toHaveLength(CUES[cue].length);
    CUES[cue].forEach((note, i) => {
      expect(played[i].type).toBe('sine');
      expect(played[i].hz).toBeCloseTo(note.hz, 6);
      expect(played[i].starts).toHaveLength(1);
      expect(played[i].starts[0]).toBeCloseTo(T0 + note.at, 6);
      expect(played[i].stops).toHaveLength(1);
      expect(played[i].stops[0]).toBeCloseTo(T0 + note.at + note.seconds, 6);
    });
  });

  // plan step 1: each oscillator "through one GainNode", which reaches the speakers
  it.each(ALL)('%s routes every oscillator through its own gain to the destination', (cue) => {
    const { ctx, nodes, destination } = fakeContext();
    playCue(cue, ctx as unknown as AudioContext);
    expect(gains(nodes)).toHaveLength(CUES[cue].length);
    for (const osc of oscs(nodes)) {
      const [gain] = osc.outs as FakeNode[];
      expect(gain?.kind).toBe('gain');
      expect(gain.outs).toContain(destination);
    }
  });

  // plan step 1: gain "rises to PEAK_GAIN (0.15) in 10 ms and falls exponentially to 0.0001 by
  // the note's end"; its test list: "gain peak ≤ PEAK_GAIN and ends near 0"
  it.each(ALL)('%s: each note peaks at PEAK_GAIN and ends near silence', (cue) => {
    const { ctx, nodes } = fakeContext('running', T0);
    playCue(cue, ctx as unknown as AudioContext);
    const played = oscs(nodes);
    CUES[cue].forEach((note, i) => {
      const { log } = played[i].outs[0] as FakeNode;
      const values = log.map((e) => e.value);
      expect(Math.max(...values)).toBeLessThanOrEqual(PEAK_GAIN + 1e-9);
      const peak = log.find((e) => Math.abs(e.value - PEAK_GAIN) < 1e-9 && e.time !== undefined);
      expect(peak?.time).toBeCloseTo(T0 + note.at + 0.01, 6);
      const last = log.at(-1)!;
      expect(last.value).toBeLessThanOrEqual(0.001);
      expect(last.value).toBeGreaterThan(0); // an exponential ramp can't target 0
      expect(last.time).toBeCloseTo(T0 + note.at + note.seconds, 6);
    });
  });

  // plan step 1: "Resumes the context first whenever state !== 'running'" (iOS 'suspended' until
  // a tap, 'interrupted' after a call or backgrounding)
  it.each(['suspended', 'interrupted'])('resumes a %s context and still plays', (state) => {
    const { ctx, nodes } = fakeContext(state);
    playCue('right', ctx as unknown as AudioContext);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(oscs(nodes)).toHaveLength(CUES.right.length);
  });

  it('does not resume a running context', () => {
    const { ctx } = fakeContext('running');
    playCue('wrong', ctx as unknown as AudioContext);
    expect(ctx.resume).not.toHaveBeenCalled();
  });

  // plan step 1: "playCue with no context does nothing"
  it.each(ALL)('%s with no context does nothing', (cue) => {
    expect(() => playCue(cue, undefined)).not.toThrow();
  });
});

describe('appAudio (plan step 1)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    stubNodes();
    vi.resetModules();
  });
  // A fresh module per test, as appAudio keeps its one context.
  const load = async () => import('./sound');

  // plan step 1: "one lazily created AudioContext, made on the first cue"
  it('makes one AudioContext on first use, and reuses it', async () => {
    const made = vi.fn();
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'running';
        constructor() {
          made();
        }
      },
    );
    const { appAudio } = await load();
    expect(made).not.toHaveBeenCalled();
    const first = appAudio();
    expect(first).toBeDefined();
    expect(appAudio()).toBe(first);
    expect(made).toHaveBeenCalledTimes(1);
  });

  // plan step 1: "No AudioContext (or a constructor that throws) → undefined, and playCue with no
  // context does nothing"
  it.each([
    ['missing', undefined],
    [
      'throwing',
      class {
        constructor() {
          throw new Error('NotSupportedError');
        }
      },
    ],
  ])('an AudioContext that is %s gives undefined, and cues do nothing', async (_, Ctor) => {
    vi.stubGlobal('AudioContext', Ctor);
    const { appAudio, playCue: play } = await load();
    let audio: AudioContext | undefined;
    expect(() => (audio = appAudio())).not.toThrow();
    expect(audio).toBeUndefined();
    expect(() => play('done', audio)).not.toThrow();
  });

  // plan step 1: "sets navigator.audioSession.type = 'ambient' where that exists"
  it("sets the audio session to 'ambient' where there is one", async () => {
    vi.stubGlobal('AudioContext', class {});
    const audioSession = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession });
    const { appAudio } = await load();
    appAudio();
    expect(audioSession.type).toBe('ambient');
  });

  it('still makes a context where there is no audio session', async () => {
    vi.stubGlobal('AudioContext', class {});
    vi.stubGlobal('navigator', {});
    const { appAudio } = await load();
    expect(appAudio()).toBeDefined();
  });
});
