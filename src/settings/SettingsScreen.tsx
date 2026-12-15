import { useState } from 'preact/hooks';
import { Icon } from '../design/Icon';
import { Stepper } from '../design/Stepper';
import { Switch } from '../design/Switch';
import { NEW_PER_DAY_MAX } from '../schedule/queue';
import { ROUND_SIZE_MAX, ROUND_SIZE_MIN } from '../today/rounds';
import { appAudio, playCue } from '../sound/sound';
import { addNewToday } from '../today/todayActions';
import { readSettings, saveSettings, type Settings } from './settings';

interface SettingsViewProps {
  settings: Settings;
  /** Called with the whole settings after each change; there is no Save button. */
  onChange: (settings: Settings) => void;
  onBack: () => void;
  /** Why today couldn't take the extra new words of a raise, if it couldn't. */
  addError?: string;
}

/** The Settings screen for given settings; `SettingsScreen` reads and saves them. */
export function SettingsView({ settings, onChange, onBack, addError }: SettingsViewProps) {
  return (
    <section class="settings" aria-labelledby="settings-title">
      <h2 id="settings-title" class="screen-title" data-focus="screen" tabIndex={-1}>
        Settings
      </h2>
      <ul class="settings-list">
        <li class="settings-row">
          <div class="settings-row__text">
            <span id="new-per-day-label">New cards per day</span>
            {/* Lowering keeps today's words: only a raise reaches today (addNewToday). */}
            <p id="new-per-day-hint" class="settings-row__hint">
              Raising it adds new words to today straight away.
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
      {addError && (
        <p class="inline-alert" role="alert">
          {addError}
        </p>
      )}
      <button type="button" class="btn btn--ghost btn--block" onClick={onBack}>
        <Icon name="arrow-left" />
        Back
      </button>
    </section>
  );
}

/**
 * The Settings screen, saving each change as it's made. A raised New cards per day also adds its
 * words to today (`addNew`). Back doesn't wait for that write: Today's reload opens its
 * transaction later, and IndexedDB runs them in order.
 */
export function SettingsScreen({
  onBack,
  addNew = addNewToday,
}: {
  onBack: () => void;
  addNew?: typeof addNewToday;
}) {
  const [settings, setSettings] = useState(readSettings);
  const [addError, setAddError] = useState<string>();
  const change = (next: Settings) => {
    // A sample as Sounds turns on; playing inside the tap also lets iOS start audio for rounds.
    if (next.sound && !settings.sound) playCue('right', appAudio());
    if (next.newPerDay > settings.newPerDay) {
      void addNew(next.newPerDay, Date.now()).then((result) =>
        setAddError(result.ok ? undefined : result.message),
      );
    }
    setSettings(next);
    saveSettings(next);
  };
  return <SettingsView settings={settings} onChange={change} onBack={onBack} addError={addError} />;
}
