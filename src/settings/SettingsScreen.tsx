import { useState } from 'preact/hooks';
import { Icon } from '../design/Icon';
import { NEW_PER_DAY_MAX } from '../schedule/queue';
import { readSettings, saveSettings, type Settings } from './settings';

interface SettingsViewProps {
  settings: Settings;
  /** Called with the whole settings after each change; there is no Save button. */
  onChange: (settings: Settings) => void;
  onBack: () => void;
}

const CAPS = Array.from({ length: NEW_PER_DAY_MAX + 1 }, (_, n) => n);

/** The Settings screen for given settings; `SettingsScreen` reads and saves them. */
export function SettingsView({ settings, onChange, onBack }: SettingsViewProps) {
  return (
    <section class="settings" aria-labelledby="settings-title">
      <h2 id="settings-title" data-focus="screen" tabIndex={-1}>
        Settings
      </h2>
      <label class="settings-field">
        New cards per day
        <select
          onChange={(event) =>
            onChange({ ...settings, newPerDay: Number(event.currentTarget.value) })
          }
        >
          {CAPS.map((n) => (
            <option key={n} value={n} selected={n === settings.newPerDay}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {/* Today's queue is fixed when first built, so a new cap waits for the next one. */}
      <p class="muted">Applies when the next day's cards are set.</p>
      <label class="settings-field">
        <input
          type="checkbox"
          checked={settings.accentsMustMatch}
          onChange={(event) =>
            onChange({ ...settings, accentsMustMatch: event.currentTarget.checked })
          }
        />
        Accents must match
      </label>
      <p class="muted">Off: cafe counts as café.</p>
      <button type="button" class="btn btn--ghost" onClick={onBack}>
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
    setSettings(next);
    saveSettings(next);
  };
  return <SettingsView settings={settings} onChange={change} onBack={onBack} />;
}
