import { useState } from 'preact/hooks';
import { ProgressRing } from './design/ProgressRing';
import { ScreenTransition } from './design/ScreenTransition';
import { UpdatePrompt } from './pwa/UpdatePrompt';

const SCREENS = ['Style', 'Progress'] as const;
type Screen = (typeof SCREENS)[number];
const PROGRESS_STEP = 0.2;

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
  const [progress, setProgress] = useState(0.4);
  const step = (delta: number) => setProgress((p) => Math.min(1, Math.max(0, p + delta)));
  return (
    <>
      <h2>Progress</h2>
      <ProgressRing value={progress} size={140} stroke={14} />
      <div class="showcase-row">
        <button type="button" class="btn btn--ghost" onClick={() => step(-PROGRESS_STEP)}>
          −
        </button>
        <button type="button" class="btn" onClick={() => step(PROGRESS_STEP)}>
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
        <div class="showcase-row" role="tablist">
          {SCREENS.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={name === screen}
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
