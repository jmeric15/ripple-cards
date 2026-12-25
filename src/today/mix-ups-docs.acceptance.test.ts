import { describe, expect, it } from 'vitest';

// Acceptance, M16 16.6, plan v2 Step 3 (README.md, docs/iphone-checklist.md). Sources:
// milestone plan ripple-m13-16-plan.md:171-172 ("… Multiple choice with the other's meaning among
// the options. README."), :268-270 (every part updates its README section and adds its iPhone
// checks), :168-170 and :264 (D8: "picked twice or more in 30 days, most frequent first, up to 5");
// design ripple-m13-16-design.md:76 "from recorded wrong picks; saves nothing"; plan.md:115-118 (v1:
// the README paragraph after Practise's, and the four checklist items, as each test names);
// :188-192 (v2 F4: README and checklist name the exceptions: front to back; pairs sharing a meaning
// or a word aren't offered; more than 3 partners → the first 3; fewer than 4 meanings → Flip cards);
// :29-32 (16.4b handoff: an item naming a card's game names every exception).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const README = read('../../README.md');
const today = README.split(/^## /m).find((s) => s.startsWith('Today')) ?? '';
const paragraphs = today.split(/\n\s*\n/).map(flat);
/** The Today section's paragraph naming the tile in bold. */
const mixUps = paragraphs.find((p) => p.includes('**Words you mix up**')) ?? '';

describe('README: the Words you mix up paragraph (plan v1 Step 3, v2 F4)', () => {
  it("names the tile in bold, in a paragraph of its own after Practise's", () => {
    const practise = paragraphs.findIndex((p) => p.includes('**Practise N weak words**'));
    expect(mixUps).not.toBe('');
    expect(practise).toBeGreaterThanOrEqual(0);
    expect(paragraphs.indexOf(mixUps)).toBeGreaterThan(practise);
  });

  it.each<[string, RegExp]>([
    ['the pairs come from wrong picks', /\bwrong\b[^.]*\bpick/i],
    ['… naming two words', /\b(?:two|other|another) words?\b|\bpairs? of words\b/i],
    ['… picked twice in 30 days', /\btwice\b[^.]*\b30 days\b/i],
    ['… most first, up to 5', /\bmost\b.*\bup to 5\b|\bup to 5\b.*\bmost\b/i],
    ['each word is asked as Multiple choice', /\bmultiple choice\b/i],
    ["… with its partner's meaning among the options", /\bmeaning\b[^.]*\boptions\b/i],
    ['nothing is saved', /\bnothing is saved\b|\bsaves nothing\b/i],
    ['words are asked front to back', /\bfront to back\b/i],
    [
      '… sharing a meaning or a word',
      /\b(?:shar\w*|same)\b[^.]*\b(?:meaning|word)\b[^.]*\b(?:meaning|word)\b/i,
    ],
    [
      '… are not offered',
      /\b(?:not|never) (?:offered|shown|asked)\b|n't (?:offered|shown)|left out/i,
    ],
    [
      'more than 3 partners get the first 3',
      /\bmore than (?:3|three)\b[^.]*\bfirst (?:3|three)\b/i,
    ],
    ['fewer than 4 meanings play Flip cards', /\bfewer than (?:4|four)\b[^.]*\bFlip cards\b/i],
  ])('says %s', (_, pattern) => {
    expect(mixUps).toMatch(pattern);
  });
});

describe('iPhone checklist: Milestone 16 Words you mix up items (plan v1 Step 3, v2 F4)', () => {
  /** Every Milestone 16 checklist item about the tile or its round, whitespace collapsed. */
  const items = flat(read('../../docs/iphone-checklist.md'))
    .split(/(?=- \[[ x]\] )/)
    .filter((item) => /Milestone 16/.test(item) && /Words you mix up/i.test(item));
  const some = (check: (item: string) => boolean) => items.some(check);

  it.each<[string, (item: string) => boolean]>([
    [
      'the tile at 320 and 390 pt, light and dark',
      (i) => /\b320\b/.test(i) && /\b390\b/.test(i) && /light and dark/i.test(i),
    ],
    ['the VoiceOver phrase', (i) => /VoiceOver/.test(i) && /pairs? you confuse/.test(i)],
    [
      "the round showing the partner's meaning",
      (i) => /\bmeaning\b/i.test(i) && /\boptions?\b/i.test(i),
    ],
    ['nothing is saved', (i) => /\bnothing is saved\b|\bsaves nothing\b/i.test(i)],
  ])('an item checks %s', (_, check) => {
    expect(some(check)).toBe(true);
  });

  // 16.4b handoff (plan.md:29-32): the item naming the round's game names every exception.
  it('the item naming Multiple choice names the exceptions too', () => {
    const game = items.filter((i) => /\bmultiple choice\b/i.test(i));
    expect(game.length).toBeGreaterThan(0);
    for (const item of game) {
      expect(item).toMatch(/\bfront to back\b/i);
      expect(item).toMatch(/\bfewer than (?:4|four)\b[^.]*\bFlip cards\b/i);
    }
    expect(some((i) => /\b(?:shar\w*|same)\b[^.]*\bmeaning\b/i.test(i))).toBe(true);
    expect(some((i) => /\bmore than (?:3|three)\b/i.test(i))).toBe(true);
  });
});
