import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { MoreWordsView } from '../today/MoreWords';
import { DecksView } from './DecksScreen';

// Acceptance, 18.3 plan v2 Step 4 (Share as CSV says it holds words only); lands with Step 4.
// Sources: milestone:291 (.git/ripple-m17-20-plan.md, approved at request.md:62-64) "Paste, file
// import and Share a deck carry no pictures (Share a deck says so)". The line's start is today's
// (share-status.test.tsx); the plan's exact ending (plan.md:159-161) is left to the plan.
// Add with AI's Share buttons: request.md:103 (Gate 1 answer 1) "a static muted line under those
// buttons"; plan.md:163-165 (v3) names the view.
type Props = Parameters<typeof DecksView>[0];
const noop = () => {};
const card: StoredCard = {
  ...{ key: 'front:uno', front: 'uno', back: 'one', deck: 'Spanish' },
  ...{ tags: [], archived: false, createdAt: 1 },
};
const props = (shared: Props['shared']): Props => ({
  ...{ cards: [card], draft: '', onRename: noop, onDraft: noop, onSave: noop, onCancel: noop },
  ...{ reverse: [], onReverse: noop, onBack: noop, paused: [], onPause: noop },
  ...{ onOnly: noop, onAll: noop, onShare: noop, shared },
});
const status = (p: Props) =>
  /role="status">([^<]*)</.exec(renderToString(<DecksView {...p} />))?.[1] ?? '';

describe('Share as CSV says the file holds no pictures (milestone:291)', () => {
  it.each([
    ['shared', /^Shared Spanish\b/],
    ['downloaded', /^Saved Spanish\.csv to Downloads\b/],
  ] as const)('once %s', (how, start) => {
    const line = status(props({ deck: 'Spanish', how }));
    expect(line).toMatch(start);
    expect(line).toMatch(/picture/i);
    expect(line).toMatch(/words only|no pictures|without (its |the )?pictures|pictures stay/i);
  });
});

describe('Add with AI’s Share buttons say the CSV holds no pictures (request.md:103, milestone:291)', () => {
  const ai: Parameters<typeof MoreWordsView>[0] = {
    ...{ line: 'Your decks are running low.', decks: ['Spanish', 'Russian'], backToFront: 0 },
    ...{ aiOpen: true, onBack: noop, onDecks: noop, onImport: noop, onToggleAi: noop },
    ...{ onCopy: noop, onShare: noop },
  };

  it('a muted line under the Share buttons, there before any share', () => {
    const page = renderToString(<MoreWordsView {...ai} />);
    const steps = page.match(/<li\b[\s\S]*?<\/li>/g) ?? [];
    const step = steps.find((li) => li.includes('Share Russian as CSV')) ?? '';
    const under = step.slice(step.lastIndexOf('</button>'));
    const lines = [...under.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)];
    const line = lines.find(([, , words]) => /picture/i.test(words));
    expect(line, 'a line about pictures under the Share buttons').toBeDefined();
    expect(line?.[1]).toMatch(/class="[^"]*\bmuted\b/);
    expect(line?.[2]).toMatch(/words only|no pictures|without (its |the )?pictures|pictures stay/i);
  });
});
