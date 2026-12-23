import { describe, expect, it } from 'vitest';

// Acceptance, plan.md step 2: the README Typing bullet describes alternative answers. Wording
// comes from request.md:38 ("dog, hound" or "run / jog" accepts either word) and the Gate 1 rule
// on request.md:67 ("/ and ; always; a comma only when every part is at most 2 words ...
// Brackets optional: "(to) run" accepts "run"").
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const typing =
  readme
    .split(/\n\s*\n|\n- /)
    .map((p) => p.replace(/\s+/g, ' ').replace(/^- /, ''))
    .find((p) => p.startsWith('**Typing**')) ?? '';

describe('README Typing bullet (plan.md step 2)', () => {
  it('exists', () => {
    expect(typing).not.toBe('');
  });

  // request.md:38 "A back like "dog, hound" ... accepts either word when typed"
  it('gives the "dog, hound" example of alternatives', () => {
    expect(typing).toMatch(/dog, hound/);
  });

  // request.md:67 "/ and ; always"
  it('names / and ; as separators', () => {
    expect(typing).toMatch(/`\/`|"\/"|\s\/\s/);
    expect(typing).toMatch(/`;`|";"/);
  });

  // request.md:67 "Hello, how are you" doesn't split
  it('says a longer phrase with a comma is not split', () => {
    expect(typing).toMatch(/Hello, how are you/);
  });

  // request.md:67 "Brackets optional: "(to) run" accepts "run""
  it('says bracketed words may be left out, with "(to) run"', () => {
    expect(typing).toMatch(/\(to\) run/);
  });
});
