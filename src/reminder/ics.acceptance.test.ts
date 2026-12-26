import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GoalMinutes } from '../schedule/goal';
import { escapeText, foldLine, reminderFile, reminderIcs } from './ics';

// Acceptance, 17.2 plan v3 Step 1 (src/reminder/ics.ts); lands with Step 1. request.md:15 "a
// calendar reminder (.ics file)"; the text is the Q10 sample (request.md:89-90,
// .git/ripple-m17-research/ripple-reminder.ics) with its URL line removed and the DESCRIPTION of
// plan.md:30-32. DTSTART / DURATION / DTSTAMP plan.md:27-30; folding and escaping plan.md:32-36; UID
// :37; refusals :37-38; reminderFile :38-39; Tests :117-122. Open details, read simply (index.md):
// `day` is a local day key (YYYY-MM-DD), `stamp` is epoch ms, reminderFile takes reminderIcs's
// argument, and the helpers are foldLine(line) (CRLF + space inserted, no terminator) and
// escapeText(value).
const SAMPLE =
  'BEGIN:VCALENDAR\r\n' +
  'VERSION:2.0\r\n' +
  'PRODID:-//Ripple//Daily reminder//EN\r\n' +
  'CALSCALE:GREGORIAN\r\n' +
  'BEGIN:VEVENT\r\n' +
  'UID:ripple-daily-reminder@ripple-cards\r\n' +
  'DTSTAMP:20261226T120000Z\r\n' +
  'DTSTART:20261227T190000\r\n' +
  'DURATION:PT15M\r\n' +
  'RRULE:FREQ=DAILY\r\n' +
  "SUMMARY:Ripple: today's words\r\n" +
  "DESCRIPTION:Open Ripple from your Home Screen and do today's rounds.\r\n" +
  'BEGIN:VALARM\r\n' +
  'ACTION:DISPLAY\r\n' +
  "DESCRIPTION:Ripple: today's words\r\n" +
  'TRIGGER:PT0M\r\n' +
  'END:VALARM\r\n' +
  'END:VEVENT\r\n' +
  'END:VCALENDAR\r\n';
const ARGS = {
  ...{ time: '19:00', minutes: 15 as GoalMinutes, day: '2026-12-27' },
  stamp: Date.UTC(2026, 11, 26, 12), // the sample's DTSTAMP, 2026-12-26 12:00 UTC
};
const octets = (s: string) => new TextEncoder().encode(s).length;
/** True when `s` survives UTF-8 (a lone surrogate or a replacement character means a split). */
const intact = (s: string) =>
  new TextDecoder().decode(new TextEncoder().encode(s)) === s && !s.includes('�');

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('reminderIcs (plan Step 1)', () => {
  // plan.md:117-118 "the exact text for 19:00 / 15 min / 2026-12-27 / a stamp equals the Q10 sample
  // with its URL line removed and the new DESCRIPTION (CRLF)"; no URL line (plan.md:30-31)
  it("19:00, 15 min, 2026-12-27: the Q10 sample without its URL line, Step 1's DESCRIPTION, CRLF", () => {
    expect(reminderIcs(ARGS)).toBe(SAMPLE);
  });

  // plan.md:27-29 DTSTART = day + time (HH:MM → HHMM00, floating), DURATION:PT{minutes}M; Tests
  // :118 "07:05 and 23:59; 10 and 20 minutes"; :37 00:00 is the first allowed time
  it.each<[string, GoalMinutes, string, string, string]>([
    ['07:05', 10, '2027-01-05', 'DTSTART:20270105T070500', 'DURATION:PT10M'],
    ['23:59', 20, '2026-12-27', 'DTSTART:20261227T235900', 'DURATION:PT20M'],
    ['00:00', 15, '2026-12-27', 'DTSTART:20261227T000000', 'DURATION:PT15M'],
  ])('%s, %i min, %s: %s, %s', (time, minutes, day, start, length) => {
    expect(reminderIcs({ ...ARGS, time, minutes, day })).toBe(
      SAMPLE.replace('DTSTART:20261227T190000', start).replace('DURATION:PT15M', length),
    );
  });

  // plan.md:29-30 "DTSTAMP = stamp in UTC (YYYYMMDDTHHMMSSZ)": the same in any zone (Auckland is a
  // day ahead of UTC here)
  it('writes DTSTAMP in UTC wherever the phone is', () => {
    vi.stubEnv('TZ', 'Pacific/Auckland');
    const ics = reminderIcs({ ...ARGS, stamp: Date.UTC(2027, 5, 1, 23, 4, 5) });
    expect(ics).toContain('\r\nDTSTAMP:20270601T230405Z\r\n');
  });

  // plan.md:37-38 "Refuses (throws) a time not HH:MM 00:00–23:59, naming the bad value"; Tests :121
  it.each(['7pm', '24:00', '19:60'])('refuses the time %j, naming it', (time) => {
    const args = { ...ARGS, time };
    expect(() => reminderIcs(args)).toThrow(time);
  });

  it('refuses an empty time (a cleared field)', () => {
    const args = { ...ARGS, time: '' };
    expect(() => reminderIcs(args)).toThrow();
  });
});

describe('folding (plan Step 1)', () => {
  // plan.md:33-35 "folded so every physical line is at most 75 octets counting a continuation's
  // leading space, never splitting a UTF-8 character"; Tests :119-120
  it('leaves a line of exactly 75 octets whole', () => {
    const line = `DESCRIPTION:${'a'.repeat(63)}`; // 12 + 63 = 75 octets
    expect(foldLine(line)).toBe(line);
  });

  it.each([
    ['76 ASCII octets', `DESCRIPTION:${'a'.repeat(64)}`],
    ['200 ASCII octets', `DESCRIPTION:${'a'.repeat(188)}`],
    ['Cyrillic, 2 octets a letter (M20)', `SUMMARY:${'я'.repeat(60)}`], // 8 + 120 octets
    ['4-octet characters', `SUMMARY:${'😀'.repeat(30)}`], // 8 + 120 octets
  ])(
    'folds %s: lines of ≤ 75 octets, space-led, no character split, unfolding to it',
    (_, line) => {
      const folded = foldLine(line);
      const physical = folded.split('\r\n');
      expect(physical.length).toBeGreaterThan(1);
      expect(physical.filter((part) => octets(part) > 75)).toEqual([]);
      expect(physical.slice(1).filter((part) => !part.startsWith(' '))).toEqual([]);
      expect(physical.filter((part) => !intact(part))).toEqual([]);
      expect(folded.replace(/\r\n /g, '')).toBe(line);
    },
  );
});

describe('TEXT escaping (plan Step 1)', () => {
  // plan.md:35-36 "SUMMARY and DESCRIPTION escaped as TEXT (`\\`, `;`, `,`, newline)"; Tests :121.
  // The sample's SUMMARY keeps its colon and apostrophe.
  it.each([
    ['a semicolon', 'a;b', 'a\\;b'],
    ['a comma', 'a,b', 'a\\,b'],
    ['a backslash', 'a\\b', 'a\\\\b'],
    ['a newline', 'a\nb', 'a\\nb'],
    ['all four, each escaped once', 'x\\;,\ny', 'x\\\\\\;\\,\\ny'],
    ['nothing in "Ripple: today\'s words"', "Ripple: today's words", "Ripple: today's words"],
  ])('escapes %s', (_, value, escaped) => {
    expect(escapeText(value)).toBe(escaped);
  });
});

describe('reminderFile (plan Step 1)', () => {
  // plan.md:38-39 "File([…], 'ripple-reminder.ics', { type: 'text/calendar' })"; Tests :122
  it('is ripple-reminder.ics, text/calendar, holding the reminder text', async () => {
    const file = reminderFile(ARGS);
    expect([file.name, file.type]).toEqual(['ripple-reminder.ics', 'text/calendar']);
    expect(await file.text()).toBe(SAMPLE);
  });
});
