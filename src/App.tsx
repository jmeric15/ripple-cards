import { useState } from 'preact/hooks';
import { ProgressRing } from './design/ProgressRing';
import { ScreenTransition } from './design/ScreenTransition';
import { UpdatePrompt } from './pwa/UpdatePrompt';

const SCREENS = ['Style', 'Progress'] as const;
type Screen = (typeof SCREENS)[number];
// The ring moves in fifths; counting whole steps avoids float drift (0.2 * 5 steps down left 5.55e-17).
const PROGRESS_STEPS = 5;

export const stepProgress = (steps: number, delta: number) =>
  Math.min(PROGRESS_STEPS, Math.max(0, steps + delta));

// A showcase of the design system until the real screens arrive.
function StyleScreen() {
  return (
    <>
      <h2>Type and buttons</h2>
      <p class="muted">Warm, rounded and playful, in light and dark.</p>
      <div class="showcase-row">
        <button type="button" class="btn">
          Start
        </button>
        <button type="button" class="btn btn--secondary">
          Practise
        </button>
        <button type="button" class="btn btn--ghost">
          Later
        </button>
      </div>
      <div class="card">
        <h3>A card</h3>
        <p class="muted">Cards hold a game, a stat or a setting.</p>
      </div>
    </>
  );
}

function ProgressScreen() {
  const [steps, setSteps] = useState(2);
  const step = (delta: number) => setSteps((s) => stepProgress(s, delta));
  return (
    <>
      <h2>Progress</h2>
      <ProgressRing value={steps / PROGRESS_STEPS} size={140} stroke={14} />
      <div class="showcase-row">
        <button type="button" class="btn btn--ghost" onClick={() => step(-1)}>
          −
        </button>
        <button type="button" class="btn" onClick={() => step(1)}>
          +
        </button>
      </div>
    </>
  );
}

export function App() {
  const [screen, setScreen] = useState<Screen>('Style');
  return (
    <>
      <main>
        <h1>Ripple</h1>
        <div class="showcase-row" role="group" aria-label="Showcase screen">
          {SCREENS.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={name === screen}
              class={name === screen ? 'btn btn--secondary' : 'btn btn--ghost'}
              onClick={() => setScreen(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <ScreenTransition screenKey={screen}>
          {screen === 'Style' ? <StyleScreen /> : <ProgressScreen />}
        </ScreenTransition>
      </main>
      <UpdatePrompt />
    </>
  );
}
