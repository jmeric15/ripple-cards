import { describe, expect, it } from 'vitest';

// Acceptance, plan.md Step 3 (docs). request.md:54-55 "This changes the README rule 'every card
// due today stays in the day'. Update the README"; request.md:75 the README sentence Gate 1 picked.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');
const sentences = readme.split(/(?<=[.!?])\s/);

describe('README: the capped catch-up (plan Step 3)', () => {
  // request.md:75 README: "Every card that falls due today stays in the day; after time away, at
  // most 50 overdue cards join each day."
  it('states the Gate 1 rule', () => {
    expect(readme).toContain(
      'Every card that falls due today stays in the day; after time away, at most 50 overdue cards join each day',
    );
  });

  // request.md:75 "most overdue first"
  it('says the most overdue join first', () => {
    expect(readme).toMatch(/most overdue first/i);
  });

  // request.md:54 the old rule changes
  it('drops the old rule', () => {
    expect(readme).not.toContain('Every card due today stays in the day.');
  });

  // request.md:75 "No new words while any are held back"
  it('says no new words come while cards are held back', () => {
    const says = sentences.filter(
      (s) => /new words/i.test(s) && /held back|catching up|caught up/i.test(s),
    );
    expect(says.length).toBeGreaterThan(0);
  });
});
