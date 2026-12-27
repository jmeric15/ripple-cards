import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../design/Icon';
import { Stepper } from '../design/Stepper';
import { Switch } from '../design/Switch';
import { askToShow, badgeSupport, permissionNow, showCount, type BadgeSupport } from '../pwa/badge';
import { ReminderRow, useReminder, type ReminderRowProps } from '../reminder/ReminderRow';
import { appAudio, playCue } from '../sound/sound';
import { localDayKey } from '../schedule/day';
import { GOAL_ESTIMATES, GOAL_LEVELS, GOAL_MINUTES, goalReviewsLine } from '../schedule/goal';
import { addNewToday, refreshBadge } from '../today/todayActions';
import { readSettings, saveSettings, type Settings } from './settings';

/** Count on the app icon's own state: explaining iPhone's prompt, or refused by it. */
type BadgeAsk = 'idle' | 'asking' | 'denied';

interface BadgeRowProps {
  support: BadgeSupport;
  on: boolean;
  ask: BadgeAsk;
  onSwitch: (on: boolean) => void;
  onContinue: () => void;
  onNotNow: () => void;
}

/** The Count on the app icon row: a hint in a browser tab, a switch in the Home Screen app. */
function BadgeRow({ support, on, ask, onSwitch, onContinue, onNotNow }: BadgeRowProps) {
  if (support === 'none') return null;
  // Also when notifications were turned off in iPhone Settings after the switch went on.
  const denied = ask === 'denied' || (support === 'app' && on && permissionNow() === 'denied');
  const hint =
    support === 'tab'
      ? 'Works in the Home Screen app.'
      : denied
        ? 'Notifications are off for Ripple: turn them on in Settings → Notifications → Ripple.'
        : "Today's cards left, on Ripple's icon. It changes while Ripple is open.";
  return (
    <li class={ask === 'asking' ? 'settings-row settings-row--asking' : 'settings-row'}>
      <div class="settings-row__text">
        <span id="badge-label">Count on the app icon</span>
        <p id="badge-hint" class="settings-row__hint">
          {hint}
        </p>
      </div>
      {support === 'app' && (
        <Switch
          checked={on}
          labelledBy="badge-label"
          describedBy="badge-hint"
          data={{ 'data-focus': 'badge-switch' }}
          onChange={onSwitch}
        />
      )}
      {ask === 'asking' && (
        <div class="settings-row__ask">
          <p id="badge-reason" class="settings-row__hint">
            iPhone will ask to allow notifications. That's what lets Ripple show a number. Ripple
            never sends any.
          </p>
          <div class="settings-row__ask-actions">
            {/* Focus lands here as the reason opens: VoiceOver reads the reason with the button. */}
            <button
              type="button"
              class="btn"
              data-focus="badge-continue"
              aria-describedby="badge-reason"
              onClick={onContinue}
            >
              Continue
            </button>
            <button type="button" class="btn btn--ghost" onClick={onNotNow}>
              Not now
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

interface SettingsViewProps {
  settings: Settings;
  /** Called with the whole settings after each change; there is no Save button. */
  onChange: (settings: Settings) => void;
  onBack: () => void;
  /** Why today couldn't take the extra new words of a raise, if it couldn't. */
  addError?: string;
  /** Count on the app icon's row, all but its saved switch (`settings.appBadge`). */
  badge?: Omit<BadgeRowProps, 'on'>;
  /** The Daily reminder row. */
  reminder?: ReminderRowProps;
}

/** The Settings screen for given settings; `SettingsScreen` reads and saves them. */
export function SettingsView({
  settings,
  onChange,
  onBack,
  addError,
  badge,
  reminder,
}: SettingsViewProps) {
  const reviews = goalReviewsLine(settings.dailyGoal.minutes);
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
          </div>
          <Stepper
            labelledBy="daily-goal-label"
            describedBy={`daily-goal-hint daily-goal-estimate${reviews ? ' daily-goal-reviews' : ''}`}
            value={settings.dailyGoal.minutes}
            values={GOAL_MINUTES}
            unit="min"
            name={(minutes) => GOAL_LEVELS[minutes].name}
            onChange={(minutes) => onChange({ ...settings, dailyGoal: { minutes } })}
          />
          {/* The lines that change with the goal sit under the stepper: above it, a line wrapping
              differently or the reviews line appearing would move the stepper under the finger. */}
          <div class="settings-row__text">
            <p id="daily-goal-estimate" class="settings-row__hint">
              {GOAL_ESTIMATES[settings.dailyGoal.minutes]}
            </p>
            {reviews && (
              <p id="daily-goal-reviews" class="settings-row__hint settings-row__reviews">
                <Icon name="trend-up" />
                {reviews}
              </p>
            )}
          </div>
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
        {badge && <BadgeRow {...badge} on={settings.appBadge} />}
        {reminder && <ReminderRow {...reminder} />}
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
  badge = badgeSupport(),
  // badgeSupport has already asked: 'tab' is a browser tab; with no window, not the app.
  installed = badge !== 'tab' && typeof window !== 'undefined',
}: {
  onBack: () => void;
  addNew?: typeof addNewToday;
  /** Where Count on the app icon can work; read from the window by default. */
  badge?: BadgeSupport;
  /** True in the Home Screen app. */
  installed?: boolean;
}) {
  const [settings, setSettings] = useState(readSettings);
  const [addError, setAddError] = useState<string>();
  const [badgeAsk, setBadgeAsk] = useState<BadgeAsk>('idle');
  // Focus follows the explanation: to Continue as it opens, back to the switch as it closes.
  const shownAsk = useRef(badgeAsk);
  useEffect(() => {
    if (shownAsk.current === badgeAsk) return;
    shownAsk.current = badgeAsk;
    const target = badgeAsk === 'asking' ? 'badge-continue' : 'badge-switch';
    document.querySelector<HTMLElement>(`[data-focus="${target}"]`)?.focus();
  }, [badgeAsk]);
  const reminder = useReminder(settings.dailyGoal.minutes, installed);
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
  // From what's stored, not this render's settings: Allow can come after other changes were made
  // (Chrome's prompt leaves the page usable), and each change is saved as it's made.
  const saveBadge = (appBadge: boolean) => {
    const next = { ...readSettings(), appBadge };
    setSettings(next);
    saveSettings(next);
  };
  const showBadge = () => {
    setBadgeAsk('idle');
    saveBadge(true);
    void refreshBadge(localDayKey(Date.now()));
  };
  // iOS asks only once, so the reason comes first, and only while it can still ask.
  const switchBadge = (on: boolean) => {
    if (!on) {
      setBadgeAsk('idle');
      saveBadge(false);
      return showCount(0);
    }
    const permission = permissionNow();
    if (permission === 'granted') return showBadge();
    setBadgeAsk(permission === 'ask' ? 'asking' : 'denied');
  };
  // Asked inside the tap: iOS ignores a request made after an await.
  const askForBadge = () =>
    void askToShow().then((answer) => (answer === 'granted' ? showBadge() : setBadgeAsk('denied')));
  return (
    <SettingsView
      settings={settings}
      onChange={change}
      onBack={onBack}
      addError={addError}
      badge={{
        support: badge,
        ask: badgeAsk,
        onSwitch: switchBadge,
        onContinue: askForBadge,
        onNotNow: () => setBadgeAsk('idle'),
      }}
      reminder={reminder}
    />
  );
}
