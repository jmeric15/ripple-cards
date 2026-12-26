import { useState } from 'preact/hooks';
import { localDayKey } from '../schedule/day';
import type { GoalMinutes } from '../schedule/goal';
import { addToCalendar, openCalendarFile, type CalendarResult } from './addToCalendar';
import { REMINDER_FILE_NAME, reminderFile } from './ics';

const START_TIME = '19:00';

/** What the row says after Add to Calendar: a plain status, or an error as an inline alert. */
interface ReminderNote {
  text: string;
  alert: boolean;
}

/** The note for a result; closing the share sheet has none (the row stays as it was). */
function noteFor(result: CalendarResult): ReminderNote | undefined {
  switch (result.status) {
    case 'saved':
      return result.how === 'shared'
        ? { text: 'Sent to the share sheet.', alert: false }
        : { text: `Saved ${REMINDER_FILE_NAME}: open it to add the event.`, alert: false };
    case 'cancelled':
      return undefined;
    case 'error':
      return { text: result.message, alert: true };
    // Safari's Ripple keeps its own settings, so its event lasts the goal set there.
    case 'noShare':
      return {
        text: "This iPhone can't share the file from the Home Screen app. Open Ripple in Safari, set the same daily goal there, then use Add to Calendar or Open the file.",
        alert: true,
      };
  }
}

export interface ReminderRowProps {
  /** The time field's value: "HH:MM", or "" once cleared. */
  time: string;
  /** In the Home Screen app, which has no Open the file (a tab's route to Safari's preview). */
  installed: boolean;
  note?: ReminderNote;
  onTime: (time: string) => void;
  onAdd: () => void;
  onOpen: () => void;
}

/**
 * The Daily reminder row's state: the time (not stored) and the last result. Each tap builds the
 * file then, from the time and daily goal as they are.
 */
export function useReminder(minutes: GoalMinutes, installed: boolean): ReminderRowProps {
  const [time, setTime] = useState(START_TIME);
  const [note, setNote] = useState<ReminderNote>();
  const fileNow = () => {
    if (time === '') return undefined;
    const now = Date.now();
    return reminderFile({ time, minutes, day: localDayKey(now), stamp: now });
  };
  return {
    time,
    installed,
    note,
    onTime: (next) => {
      setTime(next);
      setNote(undefined);
    },
    // addToCalendar runs inside the tap: iOS ignores a share started after an await.
    onAdd: () => {
      const file = fileNow();
      if (file) {
        void addToCalendar(file, { installed }).then((result) => {
          const next = noteFor(result);
          if (next) setNote(next);
        });
      }
    },
    onOpen: () => {
      const file = fileNow();
      if (file) openCalendarFile(file);
    },
  };
}

/** Daily reminder: an .ics file with one event a day, handed to Calendar; nothing is stored. */
export function ReminderRow({ time, installed, note, onTime, onAdd, onOpen }: ReminderRowProps) {
  const cleared = time === '';
  return (
    <li class="settings-row settings-row--reminder">
      <div class="settings-row__text">
        <span>Daily reminder</span>
        <p id="reminder-hint" class="settings-row__hint">
          One event every day at this time, with an alert, as long as your daily goal. Nothing is
          stored in Ripple: change or delete it in Calendar.
        </p>
        {/* A repeating event also offers Delete This Event Only, which keeps the rest of it. */}
        <p id="reminder-change" class="settings-row__hint">
          To change the time, delete the event in Calendar (Delete All Future Events), then add it
          again.
        </p>
      </div>
      <label class="reminder__time">
        Reminder time
        <input
          type="time"
          class="field-input"
          aria-describedby="reminder-hint reminder-change"
          value={time}
          onInput={(event) => onTime((event.currentTarget as HTMLInputElement).value)}
        />
      </label>
      <div class="reminder__actions">
        <button
          type="button"
          class="btn"
          aria-describedby="reminder-steps"
          disabled={cleared}
          onClick={onAdd}
        >
          Add to Calendar
        </button>
        {!installed && (
          <button type="button" class="btn btn--secondary" disabled={cleared} onClick={onOpen}>
            Open the file
          </button>
        )}
      </div>
      <ul id="reminder-steps" class="reminder__steps settings-row__hint">
        <li>If Calendar is in the share sheet, choose it.</li>
        <li>Else choose Mail, send it to yourself, then tap the file in the email and Add All.</li>
        <li>Or Save to Files and open it there.</li>
      </ul>
      {/* Always present, so VoiceOver reads a status that appears in it. */}
      <p class="reminder__status settings-row__hint" role="status">
        {note && !note.alert && note.text}
      </p>
      {note?.alert && (
        <p class="inline-alert" role="alert">
          {note.text}
        </p>
      )}
    </li>
  );
}
