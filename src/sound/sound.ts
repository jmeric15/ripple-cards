/** A short tone that plays with feedback already on screen; never the only sign of a result. */
export type Cue = 'right' | 'wrong' | 'done';

/** One note: its pitch, when it starts after the cue does, and how long it lasts (seconds). */
interface Note {
  hz: number;
  at: number;
  seconds: number;
}

// Tones made in code: no audio files to download or cache, so they work offline.
export const CUES: Record<Cue, Note[]> = {
  right: [
    { hz: 659.25, at: 0, seconds: 0.1 }, // E5
    { hz: 880, at: 0.08, seconds: 0.16 }, // A5
  ],
  wrong: [
    { hz: 329.63, at: 0, seconds: 0.14 }, // E4
    { hz: 246.94, at: 0.12, seconds: 0.2 }, // B3
  ],
  // Starts once either answer tone has ended (wrong is the longer), so the two follow, not clash.
  done: [
    { hz: 523.25, at: 0.34, seconds: 0.12 }, // C5
    { hz: 659.25, at: 0.44, seconds: 0.12 }, // E5
    { hz: 783.99, at: 0.54, seconds: 0.26 }, // G5
  ],
};

/** The loudest a note gets: quiet beside a phone's other sounds. */
export const PEAK_GAIN = 0.15;
const RISE_SECONDS = 0.01;
// An exponential ramp can't reach 0, so notes fade to this instead.
const SILENT = 0.0001;

/** Plays `cue` on `audio`; no context (no Web Audio here) plays nothing. */
export function playCue(cue: Cue, audio: AudioContext | undefined): void {
  if (!audio) return;
  // iOS starts a context 'suspended' until a tap, and 'interrupted' after a call or backgrounding.
  if (audio.state !== 'running') void audio.resume().catch(() => {});
  const start = audio.currentTime;
  for (const { hz, at, seconds } of CUES[cue]) {
    const [from, to] = [start + at, start + at + seconds];
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(SILENT, from);
    gain.gain.linearRampToValueAtTime(PEAK_GAIN, from + RISE_SECONDS);
    gain.gain.exponentialRampToValueAtTime(SILENT, to);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(from);
    osc.stop(to);
  }
}

// Safari 17's audio session: 'ambient' lets the silent switch mute tones and music keep playing.
// Not in TypeScript's DOM types yet.
type WithAudioSession = Navigator & { audioSession?: { type: string } };

let shared: AudioContext | undefined;

/**
 * The app's one audio context, made on first use: call it from a tap, which iOS needs to let it
 * play. Undefined where Web Audio is missing or refuses.
 */
export function appAudio(): AudioContext | undefined {
  if (shared) return shared;
  try {
    shared = new AudioContext();
  } catch {
    return undefined; // no Web Audio (ReferenceError) or a refused context
  }
  const session = (globalThis.navigator as WithAudioSession | undefined)?.audioSession;
  if (session) session.type = 'ambient';
  return shared;
}
