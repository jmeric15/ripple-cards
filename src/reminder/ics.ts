import type { GoalMinutes } from '../schedule/goal';

/** What the daily reminder needs: the time of day, its length, the first day and the file's time. */
export interface ReminderEvent {
  /** "HH:MM", 00:00–23:59, from the time field. */
  time: string;
  /** The daily goal, the event's length. */
  minutes: GoalMinutes;
  /** The first day, a local day key (YYYY-MM-DD). */
  day: string;
  /** When the file is made (epoch ms): its DTSTAMP. */
  stamp: number;
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
// RFC 5545 3.1: a content line is at most 75 octets; a continuation starts with one space.
const LINE_OCTETS = 75;
const TITLE = "Ripple: today's words";
// No URL: a link tapped in Calendar opens Safari, whose Ripple has none of the Home Screen app's words.
const DETAILS = "Open Ripple from your Home Screen and do today's rounds.";
// Stable, so adding it again is the same event to Calendar.
const UID = 'ripple-daily-reminder@ripple-cards';

export const REMINDER_FILE_NAME = 'ripple-reminder.ics';

const octets = (text: string) => new TextEncoder().encode(text).length;

/** `line` folded so no physical line passes 75 octets (the space included), never splitting a
 * character; Russian text (M20) is 2 octets a letter. */
export function foldLine(line: string): string {
  const parts: string[] = [];
  let part = '';
  for (const char of line) {
    const limit = parts.length === 0 ? LINE_OCTETS : LINE_OCTETS - 1;
    if (octets(part + char) > limit) {
      parts.push(part);
      part = '';
    }
    part += char;
  }
  return [...parts, part].join('\r\n ');
}

/** A TEXT value escaped as RFC 5545 3.3.11 asks: backslash, semicolon, comma and newline. */
export const escapeText = (value: string): string =>
  value.replace(/[\\;,]/g, (char) => `\\${char}`).replace(/\n/g, '\\n');

/** DTSTAMP's UTC form, 20261226T120000Z. */
const utcStamp = (stamp: number) =>
  new Date(stamp).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

/**
 * The daily reminder as an .ics file's text: one event every day at `time` in the phone's own time
 * zone (floating), lasting `minutes`, with an alert at its start. Throws on a time that isn't
 * HH:MM between 00:00 and 23:59, naming it.
 */
export function reminderIcs({ time, minutes, day, stamp }: ReminderEvent): string {
  const at = TIME.exec(time);
  if (!at) throw new Error(`The reminder time "${time}" isn't HH:MM between 00:00 and 23:59`);
  const start = `${day.replace(/-/g, '')}T${at[1]}${at[2]}00`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ripple//Daily reminder//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${UID}`,
    `DTSTAMP:${utcStamp(stamp)}`,
    `DTSTART:${start}`,
    `DURATION:PT${minutes}M`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:${escapeText(TITLE)}`,
    `DESCRIPTION:${escapeText(DETAILS)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(TITLE)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map((line) => `${foldLine(line)}\r\n`).join('');
}

/** The reminder as the file the share sheet and Safari's calendar preview take. */
export const reminderFile = (event: ReminderEvent): File =>
  new File([reminderIcs(event)], REMINDER_FILE_NAME, { type: 'text/calendar' });
