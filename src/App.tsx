import { useEffect, useState } from 'preact/hooks';
import { Pip, PIP_POSES } from './design/Pip';
import { ProgressRing } from './design/ProgressRing';
import { ScreenTransition } from './design/ScreenTransition';
import { countCards } from './import/importActions';
import { ImportScreen } from './import/ImportScreen';
import { UpdatePrompt } from './pwa/UpdatePrompt';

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

function PipScreen() {
  return (
    <>
      <h2>Pip</h2>
      <div class="showcase-row">
        {PIP_POSES.map((pose) => (
          <figure key={pose} class="pip-figure">
            <Pip pose={pose} />
            {/* Pip's own label already names the pose, so VoiceOver skips the caption. */}
            <figcaption aria-hidden="true">{pose[0].toUpperCase() + pose.slice(1)}</figcaption>
          </figure>
        ))}
      </div>
    </>
  );
}

// The toggle and the page both read this, so a screen is added in one place.
export const SHOWCASE_SCREENS = {
  Style: StyleScreen,
  Progress: ProgressScreen,
  Pip: PipScreen,
};
type Screen = keyof typeof SHOWCASE_SCREENS;

function Home({ onImport }: { onImport: () => void }) {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    void countCards().then(setCount);
  }, []);
  return (
    <section class="home">
      <Pip pose="happy" size={96} />
      {count !== null && <p class="home-count">{count === 1 ? '1 card' : `${count} cards`}</p>}
      <button type="button" class="btn" onClick={onImport}>
        Import cards
      </button>
    </section>
  );
}

export function App() {
  const [screen, setScreen] = useState<Screen>('Style');
  const [importing, setImporting] = useState(false);
  return (
    <>
      <main>
        {importing ? (
          <ImportScreen onDone={() => setImporting(false)} />
        ) : (
          <HomeAndShowcase
            screen={screen}
            setScreen={setScreen}
            onImport={() => setImporting(true)}
          />
        )}
      </main>
      <UpdatePrompt />
    </>
  );
}

function HomeAndShowcase({
  screen,
  setScreen,
  onImport,
}: {
  screen: Screen;
  setScreen: (screen: Screen) => void;
  onImport: () => void;
}) {
  const Current = SHOWCASE_SCREENS[screen];
  return (
    <>
      <h1>Ripple</h1>
      {/* Remounted on return from import, so the count is read again. */}
      <Home onImport={onImport} />
      <div class="showcase-row" role="group" aria-label="Showcase screen">
        {(Object.keys(SHOWCASE_SCREENS) as Screen[]).map((name) => (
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
        <Current />
      </ScreenTransition>
    </>
  );
}
