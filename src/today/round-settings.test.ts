import { describe, expect, it } from 'vitest';

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};

// TodayScreen only starts a round after its async load, which render-to-string never runs, so
// this reads the source, as the CSS and README tests do. Code review 17b: without this line the
// Sounds switch would play its sample but leave every round silent.
describe("Today passes this phone's settings to a round", () => {
  const source = readFileSync(new URL('./TodayScreen.tsx', import.meta.url), 'utf8');
  const round = source.slice(
    source.indexOf('<Round\n'),
    source.indexOf('/>', source.indexOf('<Round\n')),
  );

  it.each([
    ['sound', 'sound={settings.sound}'],
    ['accentsMustMatch', 'accentsMustMatch={settings.accentsMustMatch}'],
  ])('%s', (_, prop) => {
    expect(round).toContain(prop);
    expect(source).toContain('const settings = readSettings();');
  });

  // M4: a round's stages carry the intro (new words, shown first) and each stage's game.
  it("the round's stages", () => {
    expect(round).toContain('stages={running.round.stages}');
  });
});
