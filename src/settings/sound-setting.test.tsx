import { options, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CUES } from '../sound/sound';
import { buttons, byClass, elements, text, type ElementNode } from '../today/testVnodes';
import { DEFAULT_SETTINGS, readSettings, saveSettings, type Settings } from './settings';
import { SettingsScreen, SettingsView } from './SettingsScreen';

// Acceptance, plan step 2 (setting and switch). request.md (M2 rules): "Any sound is off by
// default, has a Settings switch, and is never required to understand feedback." Field name,
// row ids, label and hint text, the sample cue on turning on: plan step 2. Web Audio is the
// external seam: AudioContext is stubbed with a recording fake (vi.stubGlobal).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const KEY = 'ripple.settings';
const HINT = 'Soft tones for right and wrong answers. Everything is still shown on screen.';

// Every oscillator frequency any fake context is asked to play, in order.
let played: number[] = [];
class FakeAudioContext {
  state = 'running';
  currentTime = 0;
  destination = {};
  resume = async () => {
    this.state = 'running';
  };
  createOscillator() {
    const osc = this.node();
    const frequency = {
      set value(v: number) {
        played.push(v);
      },
      setValueAtTime: (v: number) => void played.push(v),
    };
    return Object.assign(osc, { type: 'sine', frequency });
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
const hz = (...cues: (keyof typeof CUES)[]) => cues.flatMap((cue) => CUES[cue].map((n) => n.hz));

const fakeStore = (raw?: string) => {
  const map = new Map<string, string>(raw === undefined ? [] : [[KEY, raw]]);
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};

describe('Settings.sound (plan step 2)', () => {
  // request.md: "Any sound is off by default"
  it('is off by default', () => {
    expect(DEFAULT_SETTINGS.sound).toBe(false);
    expect(readSettings(fakeStore()).sound).toBe(false);
  });

  // plan step 2: settings saved before this PR have no `sound`, and read as off
  it('reads settings saved before this PR as off, keeping their other fields', () => {
    const old = readSettings(fakeStore('{"newPerDay":3,"accentsMustMatch":true}'));
    expect(old).toEqual({
      dailyGoal: { minutes: 10 }, // 15.5b: the old count 3 reads as the 10-minute goal (answer 3)
      accentsMustMatch: true,
      sound: false,
      autoAdvance: true,
      welcomed: false,
      pausedDecks: [], // M10 8.2b-1
      reverseDecks: [], // M11 9.1a
      appBadge: false, // M17 17.1
    });
  });

  // plan step 2: "anything else (… wrong type) → false"
  it.each(['true', 1, 'on', null, {}])('reads a stored sound of %j as off', (sound) => {
    expect(readSettings(fakeStore(JSON.stringify({ sound }))).sound).toBe(false);
  });

  it.each([true, false])('reads back a saved sound of %s', (sound) => {
    const store = fakeStore();
    const settings: Settings = {
      dailyGoal: { minutes: 15 },
      accentsMustMatch: false,
      sound,
      autoAdvance: true,
      welcomed: false,
      pausedDecks: [], // M10 8.2b-1
      reverseDecks: [], // M11 9.1a
      appBadge: false, // M17 17.1
    };
    saveSettings(settings, store);
    expect(readSettings(store)).toEqual(settings);
    // 15.8 changed (plan v2 Step 5: "saveSettings writes the settings only: no newPerDay"; milestone
    // plan :151 "The old `newPerDay` key is dropped here"): the settings alone (was: 15.5b's old
    // count 10 riding along for an older build)
    expect(JSON.parse(store.map.get(KEY) ?? '')).toEqual(settings);
  });
});

const attr = (el: { props: unknown }, name: string) => (el.props as Record<string, unknown>)[name];
const byId = (all: ElementNode[], id: unknown) => all.find((el) => attr(el, 'id') === id);
const view = (settings: Settings) => {
  const onChange = vi.fn();
  const tree = SettingsView({ settings, onChange, onBack: () => {} });
  return { tree, all: elements(tree), onChange };
};
const soundSwitch = (all: ElementNode[]) =>
  all.find((el) => attr(el, 'role') === 'switch' && attr(el, 'aria-labelledby') === 'sound-label');

describe('the Sounds row (plan step 2)', () => {
  // request.md: "has a Settings switch"; plan step 2: a third li.settings-row
  it('is the third row: "Sounds", its hint, and a switch', () => {
    const { tree, all } = view(DEFAULT_SETTINGS);
    const rows = byClass(tree, 'settings-row');
    expect(rows.map((r) => r.type)).toEqual(['li', 'li', 'li', 'li']); // M4: Cards per round went; 6.9: Move on
    expect(text(rows[2])).toContain('Sounds');
    expect(text(rows[2])).toContain(HINT);
    expect(text(byId(all, 'sound-label'))).toBe('Sounds');
    expect(byId(all, 'sound-label')?.type).toBe('span');
    expect(byId(all, 'sound-hint')?.type).toBe('p');
    const sw = soundSwitch(all)!;
    expect(sw).toBeDefined();
    expect(attr(sw, 'aria-describedby')).toBe('sound-hint');
    expect(soundSwitch(elements(rows[2]))).toBeDefined(); // the switch sits in the last row
  });

  // request.md: "off by default" — the switch reads off for the default settings
  it('shows the switch off by default', () => {
    expect(String(attr(soundSwitch(view(DEFAULT_SETTINGS).all)!, 'aria-checked'))).toBe('false');
  });

  it.each([true, false])('the switch reflects sound %s', (sound) => {
    const { all } = view({ ...DEFAULT_SETTINGS, sound });
    expect(String(attr(soundSwitch(all)!, 'aria-checked'))).toBe(String(sound));
  });

  // plan step 2: the switch is "bound to settings.sound"; onChange sets only `sound`
  it.each([false, true])('a tap from %s flips only sound', (sound) => {
    const settings: Settings = {
      dailyGoal: { minutes: 20 },
      accentsMustMatch: true,
      sound,
      autoAdvance: true,
      welcomed: false,
      pausedDecks: [], // M10 8.2b-1
      reverseDecks: [], // M11 9.1a
      appBadge: false, // M17 17.1
    };
    const { tree, onChange } = view(settings);
    const sw = buttons(tree).find((b) => attr(b, 'aria-labelledby') === 'sound-label')!;
    sw.props.onClick?.();
    expect(onChange.mock.calls).toEqual([[{ ...settings, sound: !sound }]]);
  });

  // The other switch still changes only its own field.
  it('the accents switch leaves sound alone', () => {
    const settings: Settings = { ...DEFAULT_SETTINGS, sound: true };
    const { tree, onChange } = view(settings);
    buttons(tree)
      .find((b) => attr(b, 'aria-labelledby') === 'accents-label')
      ?.props.onClick?.();
    expect(onChange.mock.calls).toEqual([[{ ...settings, accentsMustMatch: true }]]);
  });
});

describe("SettingsScreen's sample tone (plan step 2)", () => {
  beforeEach(() => {
    played = [];
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** SettingsScreen rendered over stored settings, returning SettingsView's onChange. */
  const screen = (stored?: Partial<Settings>) => {
    const store = fakeStore(stored && JSON.stringify({ ...DEFAULT_SETTINGS, ...stored }));
    vi.stubGlobal('localStorage', store);
    let captured: { settings: Settings; onChange: (s: Settings) => void } | undefined;
    const previous = options.vnode;
    options.vnode = (vnode: VNode) => {
      if (vnode.type === SettingsView) captured = vnode.props as unknown as typeof captured;
      previous?.(vnode);
    };
    try {
      renderToString(<SettingsScreen onBack={() => {}} />);
    } finally {
      options.vnode = previous;
    }
    return { ...captured!, store };
  };

  // plan step 2: "Turning the switch on plays the 'right' cue once as a sample"
  it("plays 'right' once when Sounds is turned on, and saves it", () => {
    const { settings, onChange, store } = screen();
    expect(settings.sound).toBe(false);
    onChange({ ...settings, sound: true });
    expect(played).toEqual(hz('right'));
    expect(JSON.parse(store.map.get(KEY) ?? '{}').sound).toBe(true);
  });

  // plan step 2: "nothing for on→off"
  it('plays nothing when Sounds is turned off', () => {
    const { settings, onChange } = screen({ sound: true });
    expect(settings.sound).toBe(true);
    onChange({ ...settings, sound: false });
    expect(played).toEqual([]);
  });

  // plan step 2: "nothing … for the other settings", with Sounds off or on
  it.each([false, true])('plays nothing for other settings with Sounds %s', (sound) => {
    const { settings, onChange } = screen({ sound });
    onChange({ ...settings, dailyGoal: { minutes: 20 } });
    onChange({ ...settings, accentsMustMatch: !settings.accentsMustMatch });
    expect(played).toEqual([]);
  });
});

// plan step 2: "README Settings paragraph names the switch and its default"
describe('README (plan step 2)', () => {
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
  const settingsSection = readme.split(/^## /m).find((s) => s.startsWith('Settings')) ?? '';
  it('the Settings section names the Sounds switch and says it is off by default', () => {
    const flat = settingsSection.replace(/\s+/g, ' ');
    expect(flat).toMatch(/\bSounds\b/);
    expect(flat).toMatch(/\bSounds\b[^.]*\boff\b|\boff\b[^.]*\bSounds\b/i);
  });
});
