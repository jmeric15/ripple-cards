import { describe, expect, it } from 'vitest';

// Acceptance, plan.md Step 3 (docs). request.md:7 the counts and bar the user will see; README and
// iPhone checklist are where the user reads what Today shows and what to check on the phone.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const section = (doc: string, heading: string) =>
  flat(doc.split(/^## /m).find((s) => s.startsWith(heading)) ?? '');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');

describe('README Today section (plan.md Step 3)', () => {
  const today = section(readme, 'Today');

  it('describes the line "N learnt · N in progress · N to learn"', () => {
    expect(today).toContain('N learnt · N in progress · N to learn');
  });

  // plan.md Step 3: learnt = a gap of 21 days or more; archived cards left out
  it('says, beside the line, that learnt is a gap of 21 days and archived cards are left out', () => {
    const at = today.indexOf('to learn');
    expect(at).toBeGreaterThan(-1);
    const near = today.slice(Math.max(0, at - 400), at + 600);
    expect(near).toMatch(/21 days/);
    expect(near).toMatch(/archived/i);
  });

  // plan.md Step 3: "the rows are joined by a line that turns green after each finished round"
  it('says the rows are joined by a line that turns green', () => {
    expect(today).toMatch(/green/i);
  });
});

describe('iPhone checklist (plan.md Step 3)', () => {
  // plan.md Step 3: the bar and line; the connector, green after a finished row
  it('has Today checks for the deck progress bar and the green connector', () => {
    const today = section(checklist, 'Today');
    expect(today).toMatch(/\bbar\b/);
    expect(today).toMatch(/to learn/);
    expect(today).toMatch(/green/i);
  });

  // plan.md Step 3: Offline "the cards are still counted" → "Today still counts them"
  it('rewords the Offline check to "Today still counts them"', () => {
    const offline = section(checklist, 'Offline');
    expect(offline).toContain('Today still counts them');
    expect(offline).not.toContain('the cards are still counted');
  });
});
