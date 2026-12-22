import { describe, expect, it } from 'vitest';

// Acceptance, plan step 4. request.md:25 "The 'Cards per round' setting goes."; request.md:36
// "remove Cards per round (Settings, README, tests)"; request.md:41 new iPhone checks go in
// docs/iphone-checklist.md. Plan step 4: README Keep going/practice "up to 8"; checklist "remove
// the two Cards per round items (Settings); add 'Settings shows three rows; Cards per round is
// gone'".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const read = (path: string) => flat(readFileSync(new URL(path, import.meta.url), 'utf8'));
const readme = read('../README.md');
const checklist = read('../docs/iphone-checklist.md');
const items = checklist.split(/(?=- \[[ x]\] )/);

describe('README (plan step 4)', () => {
  it('no longer mentions Cards per round', () => {
    expect(readme).not.toMatch(/Cards per round/i);
  });

  // M6 PR 6.1: the floor of about 10 a round, as the code cuts it (rounds.ts ROUND_MIN)
  it('says rounds hold about 10 cards or more: under 20 one round, 30 or more three', () => {
    expect(readme).toMatch(/up to three mixed rounds of about 10 cards or more/);
    expect(readme).toMatch(/under 20 cards make one round, 30 or more make three/);
  });

  // M6 PR 6.1: Keep going holds up to 10
  it('says Learn N new words and Practise N weak words take up to 10', () => {
    expect(readme).toMatch(/Learn N new words\*\*[^.]*up to 10/);
    expect(readme).toMatch(/Practise N weak words\*\*[^.]*up to 10/);
  });
});

describe('iPhone checklist (plan step 4)', () => {
  it('mentions Cards per round only in an unticked item saying Settings shows three rows', () => {
    const mentions = items.filter((i) => /Cards per round/i.test(i));
    expect(mentions).toHaveLength(1);
    expect(mentions[0]).toMatch(/^- \[ \] /);
    expect(mentions[0]).toMatch(/three rows/i);
    expect(mentions[0]).toMatch(/Cards per round is gone/i);
  });

  it('drops the old Cards per round checks (stepper, size 5 regroup)', () => {
    expect(checklist).not.toMatch(/Cards per round, group/);
    expect(checklist).not.toMatch(/At Cards per round 5/);
  });
});
