import { describe, expect, it } from 'vitest';

// Acceptance, plan step 2 (docs). Keyword-level checks of README.md and docs/iphone-checklist.md.
// request.md:42-43 '"I was right". After a typed miss, one tap re-marks it as known but hard, and
// removes the re-ask.' Where it's written (README Typing bullet, iPhone checklist) is plan step 2's.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../../README.md', import.meta.url), 'utf8'));
const checklist = flat(
  readFileSync(new URL('../../docs/iphone-checklist.md', import.meta.url), 'utf8'),
);
const typingBullet = readme.split(/ - /).find((s) => s.startsWith('**Typing**')) ?? '';

describe('docs for "I was right" (plan step 2)', () => {
  // request.md:43 "re-marks it as known but hard, and removes the re-ask"
  it('the README Typing bullet says I was right marks a typed miss known but hard, not asked again', () => {
    expect(typingBullet).toContain('I was right');
    expect(typingBullet).toMatch(/known but hard/i);
    expect(typingBullet).toMatch(/(isn't|is not|not) asked again/i);
  });

  it('the iPhone checklist has a check for I was right', () => {
    expect(checklist).toContain('I was right');
  });
});
