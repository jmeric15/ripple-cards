import { describe, expect, it } from 'vitest';

// Acceptance, plan.md step 3 (docs): "README practice paragraph (Next: Typing card; a missed
// multiple-choice word is asked again before the typed pass). docs/iphone-checklist.md: Next card
// checks (A round)." request.md:21 'A short "Next: Typing" style card marks each change of game; it
// must respect Reduce Motion, and focus/VoiceOver must land sensibly.'
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const section = (doc: string, heading: string) =>
  doc.split(/^## /m).find((s) => s.startsWith(heading)) ?? '';
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');

/** The README paragraph that starts with the Practise button. */
const practice = () =>
  flat(readme.split(/\n\s*\n/).find((p) => p.includes('Practise N weak words')) ?? '');

describe('README practice paragraph (plan step 3)', () => {
  it('names the "Next: Typing" card between the two passes', () => {
    expect(practice()).toMatch(/Next: Typing/);
  });

  // plan step 3 "a missed multiple-choice word is asked again before the typed pass"
  it('says a multiple-choice miss is asked again before the typed pass', () => {
    expect(practice()).toMatch(/before the typ/i);
  });
});

describe('iPhone checklist "A round": the Next card (plan step 3)', () => {
  /** The unticked items of the A round section that mention the Next card, each on one line. */
  const nextItems = () =>
    section(checklist, 'A round')
      .split(/^- /m)
      .slice(1)
      .map((item) => flat(`- ${item}`))
      .filter((item) => /Next:/.test(item));

  it('has an unticked check for the "Next: Typing" card', () => {
    const items = nextItems();
    expect(items.some((item) => item.startsWith('- [ ]') && /Next: Typing/.test(item))).toBe(true);
  });

  // request.md:21 "focus/VoiceOver must land sensibly"
  it('checks where VoiceOver lands on the Next card', () => {
    expect(nextItems().some((item) => /VoiceOver/.test(item))).toBe(true);
  });

  // request.md:21 "it must respect Reduce Motion": checked in A round or the Reduce Motion section
  it('checks the Next card under Reduce Motion', () => {
    const reduce = flat(section(checklist, 'Reduce Motion'));
    const inRound = nextItems().some((item) => /Reduce Motion/.test(item));
    expect(inRound || /Next (card|: )/.test(reduce)).toBe(true);
  });
});
