import { useState } from 'preact/hooks';
import { Icon } from '../design/Icon';
import { Stepper } from '../design/Stepper';
import { Switch } from '../design/Switch';
import { appAudio, playCue } from '../sound/sound';
import { GOAL_ESTIMATES, GOAL_MINUTES } from '../schedule/goal';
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
        <li class="settings-row settings-row--stack">
          <div class="settings-row__text">
            <span id="daily-goal-label">Daily goal</span>
            {/* A shorter goal keeps today's words: only a longer one reaches today (addNewToday). */}
            <p id="daily-goal-hint" class="settings-row__hint">
              Reviews come first; new words fill the time left. A longer goal adds new words to
              today straight away.
            </p>
            <p id="daily-goal-estimate" class="settings-row__hint">
              {GOAL_ESTIMATES[settings.dailyGoal.minutes]}
            </p>
          </div>
          <Stepper
            labelledBy="daily-goal-label"
            describedBy="daily-goal-hint daily-goal-estimate"
            value={settings.dailyGoal.minutes}
            values={GOAL_MINUTES}
            unit="min"
            onChange={(minutes) => onChange({ ...settings, dailyGoal: { minutes } })}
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
        <li class="settings-row">
          <div class="settings-row__text">
            <span id="advance-label">Move on after a right answer</span>
            <p id="advance-hint" class="settings-row__hint">
              With VoiceOver, turn this off so each result is read before the next card.
            </p>
          </div>
          <Switch
            checked={settings.autoAdvance}
            labelledBy="advance-label"
            describedBy="advance-hint"
            onChange={(autoAdvance) => onChange({ ...settings, autoAdvance })}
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
 * The Settings screen, saving each change as it's made. A longer daily goal also adds the words it
 * leaves room for to today (`addNew`); after a failed add, − then + tries again. Back doesn't wait for that write: Today's reload opens its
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
    if (next.dailyGoal.minutes > settings.dailyGoal.minutes) {
      void addNew(next.dailyGoal, Date.now()).then((result) =>
        setAddError(result.ok ? undefined : result.message),
      );
    }
    setSettings(next);
    // The deck lists change on the Decks screen: keep what's stored, not this screen's snapshot.
    const { pausedDecks, reverseDecks } = readSettings();
    saveSettings({ ...next, pausedDecks, reverseDecks });
  };
  return <SettingsView settings={settings} onChange={change} onBack={onBack} addError={addError} />;
}
