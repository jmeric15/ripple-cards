import { describe, expect, it } from 'vitest';
import { GOAL_MINUTES, type GoalMinutes } from '../schedule/goal';
import { reminderIcs } from './ics';

// Acceptance, intensity ladder IL1 plan v2 Step 3 (src/reminder/ics.ts: the reminder lasts any level's
// minutes). plan.md = .git/pr-cycle/feat__goal-levels/plan.md. Sources:
// - request.md:27-29 "Check everything that reads the goal …: … the reminder (reminder/)".
// - plan.md:181-183 "No code change expected (A2). A test: reminderIcs for 5 and 45 minutes gives
//   DURATION:PT5M and DURATION:PT45M"; plan.md:87-88 (A2) "`DURATION:PT${minutes}M` works for any
//   whole minutes".
// The event's length is the daily goal (ics.ts ReminderEvent.minutes); RFC 5545 PTnM is n minutes.
const ARGS = { time: '19:00', day: '2026-12-27', stamp: Date.UTC(2026, 11, 26, 12) };

describe("the reminder lasts the chosen level's minutes (plan Step 3)", () => {
  it.each<[GoalMinutes, string]>([
    [5, 'DURATION:PT5M'],
    [30, 'DURATION:PT30M'],
    [45, 'DURATION:PT45M'],
  ])('a %i-minute goal: %s', (minutes, duration) => {
    expect(GOAL_MINUTES).toContain(minutes); // a level the reminder can be made for (request.md:13)
    const lines = reminderIcs({ ...ARGS, minutes }).split('\r\n');
    expect(lines).toContain(duration);
    expect(lines.filter((line) => line.startsWith('DURATION:'))).toHaveLength(1);
  });
});
