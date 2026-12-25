import { describe, expect, it } from 'vitest';

// Acceptance, 15.5a plan.md Step 5 (:96-105), docs only for the words that step says change.
// plan.md:97-99 "README: the queue paragraph (goal fills, 5 at a time, at most 10, no backlog; the
// setting picks the goal by band until the Daily goal setting; a stored 0 now gets new words, so
// idle days with words left count as missed, r1 F2) and … :412; the Settings raise sentence
// (:452-456: raising into a higher band adds the words the longer goal leaves room for, r1 F3)".
// plan.md:100-102 "Checklist: … the Milestone 4 raise items (:595-600) rewritten for bands (r1 F3);
// the 15.2b note at iphone-checklist.md:268 ('(up to 10 a day, while new words are left)')".
// Bands: plan gate answer 3 (request.md:49-51) "0–4 → 10 min, 5–10 → 15 min, 11+ → 20 min (a stored
// 0 starts getting new words)". Design :48 "5 at a time …, at most 10 a day".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readmeRaw = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklistRaw = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
/** The README paragraph holding `marker`, whitespace flattened ('' if none). */
const paragraph = (marker: string) =>
  flat(readmeRaw.split(/\n\s*\n/).find((p) => flat(p).includes(marker)) ?? '');
const section = (heading: string) =>
  flat(checklistRaw.split(/^## /m).find((s) => s.startsWith(heading)) ?? '');

describe("README: the day's queue paragraph (plan Step 5)", () => {
  const queue = paragraph('first time Ripple opens each day');

  // plan.md:97 "goal fills, 5 at a time, at most 10, no backlog"; design :48
  it('says new words fill the goal 5 at a time, at most 10, with no review backlog rule', () => {
    expect(queue).not.toBe('');
    expect(queue).toMatch(/goal/i);
    expect(queue).toMatch(/\b(5|five) at a time/i);
    expect(queue).toMatch(/(at most|up to) (10|ten)\b/i);
    expect(queue).not.toMatch(/backlog/i);
  });

  // plan.md:97-98 "the setting picks the goal by band"; request.md:49-51 the three bands. (This
  // paragraph is in README's Today section, where no-band-docs.acceptance forbids the word "band".)
  it('says New cards per day picks a 10, 15 or 20-minute goal by band', () => {
    expect(queue).toMatch(/0\s*(–|-|to)\s*4\b/);
    expect(queue).toMatch(/5\s*(–|-|to)\s*10\b/);
    expect(queue).toMatch(/\b11\b/);
    for (const minutes of [10, 15, 20]) expect(queue).toMatch(new RegExp(`\\b${minutes}[- ]min`));
  });

  // plan.md:98-99 (r1 F2) "a stored 0 now gets new words, so idle days with words left count as missed"
  it('says idle days with words left now count as missed', () => {
    expect(queue).toMatch(/missed/i);
  });
});

describe('README: pause and Settings paragraphs (plan Step 5)', () => {
  // plan.md:99 README :412 (a reopened deck's new words); plan.md:17-18 reopening a paused deck
  // follows the goal, so its new words no longer come "up to New cards per day"
  it('no longer says a reopened deck adds new words up to New cards per day', () => {
    const pause = paragraph('**Pause**');
    expect(pause).not.toBe('');
    expect(pause).not.toContain('new words up to New cards per day');
  });

  // plan.md:99-100 (r1 F3) "raising into a higher band adds the words the longer goal leaves room
  // for"; the old "up to the new count" no longer holds (5 → 6 adds nothing, plan.md:91-92)
  it('says raising adds words only when it moves into a higher band', () => {
    const settings = paragraph('**Settings**');
    expect(settings).not.toContain('up to the new count');
    expect(settings).toMatch(/rais[^.]*band/i);
  });
});

describe('iPhone checklist (plan Step 5)', () => {
  // plan.md:100-102 and the 15.2b handoff (plan.md:156-160): the Test it first line gains
  // "(up to 10 a day, while new words are left)"
  it('Test it first: a known word brings in a new one "(up to 10 a day, while new words are left)"', () => {
    expect(section('Test it first')).toContain('(up to 10 a day, while new words are left)');
  });

  // plan.md:101 (r1 F3) the Milestone 4 raise items rewritten for bands: 10 → 12 no longer means
  // "2 more new words", and a stored 0 no longer gives a day with nothing new. The bands are named
  // by their minutes: no-band-docs.acceptance forbids the word "band" in any checklist item.
  it('Settings: the raise checks follow goal bands, not "10 → 12 shows 2 more"', () => {
    const settings = section('Settings');
    expect(settings).not.toContain('say 10 → 12');
    expect(settings).not.toContain('shows 2 more new words');
    expect(settings).not.toContain('New cards per day was 0');
    expect(settings).toMatch(/- \[ \][^[]*rais[^[]*\b(10|15|20)[- ]min/i);
  });
});
