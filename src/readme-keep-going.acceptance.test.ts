import { describe, expect, it } from 'vitest';

// Acceptance, plan.md step 4 (docs): README Today gets a "Keep going" paragraph (D10, C2) and the
// iPhone checklist checks it under Today and Round done and Day complete. request.md:7 "Keep going"
// after Day complete, never unticking the day: learn new cards.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const section = (doc: string, heading: string) =>
  flat(doc.split(/^## /m).find((s) => s.startsWith(heading)) ?? '');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
const keepGoing = (text: string) => {
  const at = text.indexOf('Keep going');
  return at < 0 ? '' : text.slice(at, at + 900);
};

describe('README Today section: Keep going', () => {
  const paragraph = keepGoing(section(readme, 'Today'));

  it.each([
    ['names the Keep going card', /Keep going/],
    ['says it comes after the day is complete', /Day complete|day is complete|finished/i],
    ['says the day stays complete (streak and ring unchanged)', /stays (done|complete)/i],
    ['says the words are new words learnt beyond the daily cap', /new words?/i],
    ['says each extra word adds to later reviews (D10)', /later reviews|comes? back/i],
    ['says a day with nothing due gets no Keep going (C2)', /nothing (was )?due/i],
  ])('%s', (_, pattern) => {
    expect(paragraph).toMatch(pattern);
  });
});

describe('iPhone checklist: Keep going', () => {
  it.each([['Today'], ['Round done and Day complete']])('the %s section checks it', (heading) => {
    expect(section(checklist, heading)).toMatch(/Keep going/);
  });
});
