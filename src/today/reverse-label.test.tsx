import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { ChoiceCardView } from './ChoiceCardView';
import { shown } from './fixtures';
import { FlipCardView } from './FlipCardView';
import { IntroCardView } from './IntroCardView';
import { TypeCardView } from './TypeCardView';
import { UnscrambleView } from './UnscrambleView';
import { puzzleOf } from './unscramble';

// M11 9.1d: a reverse card's question says "Back to front" before the meaning it asks.
const card = (key: string): StoredCard => ({
  ...{ key, front: 'dog', back: 'perro', tags: [], archived: false, createdAt: 1 },
});
const FORWARD = card('front:dog');
const REVERSE = card('rev:front:perro');
const noop = () => {};
const views: [string, (c: StoredCard) => preact.JSX.Element][] = [
  ['flip', (c) => <FlipCardView card={c} revealed={false} onReveal={noop} onAnswer={noop} />],
  [
    'choice',
    (c) => (
      <ChoiceCardView card={c} options={['perro', 'gato']} answer={0} onPick={noop} onNext={noop} />
    ),
  ],
  ['typing', (c) => <TypeCardView card={c} answer={c.back} onSubmit={noop} onNext={noop} />],
  [
    'unscramble',
    (c) => (
      <UnscrambleView
        card={c}
        puzzle={puzzleOf(c, 'unscramble', 'seed')}
        placed={[]}
        onPlace={noop}
        onRemove={noop}
        onCheck={noop}
        onNext={noop}
      />
    ),
  ],
];

describe('the "Back to front" label', () => {
  it.each(views)('leads a reverse %s question, before the meaning asked', (_, view) => {
    expect(shown(renderToString(view(REVERSE)))).toMatch(/^Back to front dog\b/);
  });

  it.each(views)('is absent from a forward %s question', (_, view) => {
    expect(renderToString(view(FORWARD))).not.toContain('Back to front');
  });

  it('replaces a new reverse card\'s "New word" label, since the word is known', () => {
    expect(shown(renderToString(<IntroCardView card={REVERSE} onNext={noop} />))).toMatch(
      /^Back to front dog perro/,
    );
    expect(renderToString(<IntroCardView card={FORWARD} onNext={noop} />)).toContain('New word');
  });
});
