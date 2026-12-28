import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { WelcomeView } from './Welcome';

// Acceptance, LT2b plan step 3b "Welcome's copy". request.md:164 (U6) "Welcome's "Keep going adds
// more new words if you want them" → drop the sentence". The rest of the done card's text is kept
// (guard): only that sentence goes.

const shown = (markup: string) =>
  markup
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
const noop = () => {};
const done = () =>
  shown(
    renderToString(
      <WelcomeView step="done" minutes={15} onGoal={noop} onNext={noop} onSkip={noop} />,
    ),
  );

describe("Welcome's done card no longer mentions Keep going (request.md:164)", () => {
  it('drops "Keep going adds more new words if you want them"', () => {
    expect(done()).not.toMatch(/Keep going/i);
    expect(done()).not.toMatch(/adds more new words/i);
  });

  // GUARD (passes at base): the card still says the day is done.
  it('still says Day complete! and done for today (guard)', () => {
    expect(done()).toContain('Today says Day complete!');
    expect(done()).toMatch(/done for today/i);
  });
});
