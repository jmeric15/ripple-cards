import { describe, expect, it } from 'vitest';

// Acceptance, plan.md Step 4 (docs). Replaces the M5 version of this file: the approved plan
// replaces "N learnt · N in progress · N to learn" with the five-level ladder (request.md:68–72).
// README and the iPhone checklist are where the user reads what Today shows and what to check.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const section = (doc: string, heading: string) =>
  flat(doc.split(/^## /m).find((s) => s.startsWith(heading)) ?? '');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
const LEVELS = ['Meet', 'Recognise', 'Build', 'Recall', 'Master'];

describe('README Today section (plan.md Step 4)', () => {
  const today = section(readme, 'Today');

  // request.md:64, :72 the five levels by name
  it.each(LEVELS)('names the level %s', (name) => {
    expect(today).toMatch(new RegExp(`\\b${name}\\b`));
  });

  // request.md:64–65 gaps 3, 7 and 21 days; plan.md Step 4 Master = learnt ("Mature" in Stats)
  it('gives the gaps (3, 7, 21 days) and says Master is "Mature" in Stats', () => {
    expect(today).toMatch(/\b3 days?\b/);
    expect(today).toMatch(/\b7 days?\b/);
    expect(today).toMatch(/\b21 days?\b/);
    expect(today).toMatch(/Mature/);
  });

  // plan.md Step 4: archived left out. M9 7.4: Build words now unscramble, so the "for now" line goes.
  // M13 13.4: Unscramble is now Spell the word.
  it('says archived cards are left out and Build words are reviewed by Spell the word', () => {
    expect(today).toMatch(/archived/i);
    expect(today).toContain('Build words are reviewed by Spell the word');
  });

  // request.md:68–70 the old line goes
  it('no longer describes "N learnt · N in progress · N to learn"', () => {
    expect(today).not.toContain('N learnt · N in progress · N to learn');
  });

  // unchanged from M5: the connector line
  it('says the rows are joined by a line that turns green', () => {
    expect(today).toMatch(/green/i);
  });
});

describe('iPhone checklist (plan.md Step 4)', () => {
  const today = section(checklist, 'Today');

  // plan.md Step 4: the deck-bar lines become ladder lines (light/dark look, VoiceOver phrase)
  it('checks the ladder in light and dark and its VoiceOver phrase', () => {
    for (const name of LEVELS) expect(today).toContain(name);
    expect(today).toMatch(/light and dark/);
    expect(today).toMatch(/\d+ Meet, \d+ Recognise, \d+ Build, \d+ Recall, \d+ Master/);
  });

  it('drops the old "to learn" deck-bar lines', () => {
    expect(today).not.toMatch(/to learn/);
    expect(today).not.toMatch(/\d+ learnt · \d+ in progress/);
  });

  it('keeps the green connector check', () => {
    expect(today).toMatch(/green/i);
  });

  // unchanged from M5
  it('keeps the Offline check "Today still counts them"', () => {
    expect(section(checklist, 'Offline')).toContain('Today still counts them');
  });
});
