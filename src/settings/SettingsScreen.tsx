import { useState } from 'preact/hooks';
import { Icon } from '../design/Icon';
import { Stepper } from '../design/Stepper';
import { Switch } from '../design/Switch';
import { NEW_PER_DAY_MAX } from '../schedule/queue';
import { ROUND_SIZE_MAX, ROUND_SIZE_MIN } from '../today/rounds';
import { appAudio, playCue } from '../sound/sound';
import { readSettings, saveSettings, type Settings } from './settings';

interface SettingsViewProps {
  settings: Settings;
  /** Called with the whole settings after each change; there is no Save button. */
  onChange: (settings: Settings) => void;
  onBack: () => void;
}

/** The Settings screen for given settings; `SettingsScreen` reads and saves them. */
export function SettingsView({ settings, onChange, onBack }: SettingsViewProps) {
  return (
    <section class="settings" aria-labelledby="settings-title">
      <h2 id="settings-title" class="screen-title" data-focus="screen" tabIndex={-1}>
        Settings
      </h2>
      <ul class="settings-list">
        <li class="settings-row">
          <div class="settings-row__text">
            <span id="new-per-day-label">New cards per day</span>
            {/* Today's queue is fixed when first built, so a new cap waits for the next one. */}
            <p id="new-per-day-hint" class="settings-row__hint">
              Applies when the next day's cards are set.
            </p>
          </div>
          <Stepper
            labelledBy="new-per-day-label"
            describedBy="new-per-day-hint"
            value={settings.newPerDay}
            min={0}
            max={NEW_PER_DAY_MAX}
            onChange={(newPerDay) => onChange({ ...settings, newPerDay })}
          />
        </li>
        <li class="settings-row">
          <div class="settings-row__text">
            <span id="round-size-label">Cards per round</span>
            {/* Only the cut changes: the day's cards stay, so rows regroup at once. */}
            <p id="round-size-hint" class="settings-row__hint">
              Every card due today still gets its turn.
            </p>
          </div>
          <Stepper
            labelledBy="round-size-label"
            describedBy="round-size-hint"
            value={settings.roundSize}
            min={ROUND_SIZE_MIN}
            max={ROUND_SIZE_MAX}
            onChange={(roundSize) => onChange({ ...settings, roundSize })}
          />
        </li>
        <li class="settings-row">
          <div class="settings-row__text">
            <span id="accents-label">Accents must match</span>
            <p id="accents-hint" class="settings-row__hint">
              Off: cafe counts as café.
            </p>
          </div>
          <Switch
            checked={settings.accentsMustMatch}
            labelledBy="accents-label"
            describedBy="accents-hint"
            onChange={(accentsMustMatch) => onChange({ ...settings, accentsMustMatch })}
          />
        </li>
        <li class="settings-row">
          <div class="settings-row__text">
            <span id="sound-label">Sounds</span>
            <p id="sound-hint" class="settings-row__hint">
              Soft tones for right and wrong answers. Everything is still shown on screen.
            </p>
          </div>
          <Switch
            checked={settings.sound}
            labelledBy="sound-label"
            describedBy="sound-hint"
            onChange={(sound) => onChange({ ...settings, sound })}
          />
        </li>
      </ul>
      <button type="button" class="btn btn--ghost btn--block" onClick={onBack}>
        <Icon name="arrow-left" />
        Back
      </button>
    </section>
  );
}

/** The Settings screen, saving each change as it's made. */
export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const [settings, setSettings] = useState(readSettings);
  const change = (next: Settings) => {
    // A sample as Sounds turns on; playing inside the tap also lets iOS start audio for rounds.
    if (next.sound && !settings.sound) playCue('right', appAudio());
    setSettings(next);
    saveSettings(next);
  };
  return <SettingsView settings={settings} onChange={change} onBack={onBack} />;
}
