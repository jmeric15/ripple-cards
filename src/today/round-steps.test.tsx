import { options, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round, RoundDone } from './Round';

// Round hands Round done the steps it opened with: the baseline for the stop moment. A round
// whose words were all answered opens on Round done, so one render shows what it was given.
const card = (key: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
});
const CARDS = ['a', 'b'].map(card);
const DAY: DayRecord = {
  ...{ day: '2026-12-22', reviews: ['a', 'b'], newCards: [] },
  answered: { a: 'right', b: 'right' },
};

/** Round done's props when Round renders with `steps`. */
const doneProps = (steps: number | undefined) => {
  let props: Record<string, unknown> | undefined;
  const previous = options.vnode;
  options.vnode = (vnode: VNode) => {
    if (vnode.type === RoundDone) props = vnode.props as Record<string, unknown>;
    previous?.(vnode);
  };
  try {
    renderToString(
      <Round day={DAY} live={CARDS} pool={[]} game="flip" onExit={() => {}} steps={steps} />,
    );
  } finally {
    options.vnode = previous;
  }
  return props;
};

describe('Round passes its starting steps to Round done', () => {
  it('steps 18 → stepsAtStart 18, no rises yet', () => {
    expect(doneProps(18)).toMatchObject({ stepsAtStart: 18, rises: [] });
  });

  it('no steps (practice) → no baseline', () => {
    expect(doneProps(undefined)?.stepsAtStart).toBeUndefined();
  });
});

// 5 × (1 → 5) = 20 steps: from 0 that would pass Drop.
const FIVE = ['uno', 'dos', 'tres', 'cuatro', 'cinco'].map((word) => ({
  word,
  from: 1 as const,
  to: 5 as const,
}));

describe('Round done without a baseline', () => {
  it('shows no stop moment, however many steps the round gained', () => {
    const html = renderToString(
      <RoundDone cards={1} missed={0} startedAt={0} onExit={() => {}} rises={FIVE} />,
    );
    expect(html).not.toContain('stop-reached');
    expect(html).toContain('round-levels');
  });
});
