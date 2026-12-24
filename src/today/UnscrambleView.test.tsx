import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { classes, elements, text, type ElementNode } from './testVnodes';
import { puzzleFor } from './unscramble';
import { UnscrambleView } from './UnscrambleView';

// Acceptance, plan step 2 (UnscrambleView, controlled). request.md Gate 0 Q3 "Tap tiles into the
// slots, and tap a placed tile to send it back. Check appears once every slot is filled, and you
// get one check. ... Wrong counts as a miss: the answer is shown"; roadmap 7.4 "VoiceOver".

const card: StoredCard = {
  ...{ key: 'front:perro', front: 'perro', back: 'dog, hound' },
  ...{ tags: [], archived: false, createdAt: 1 },
};
const puzzle = puzzleFor(card.back, 'seed');
const at = (letter: string) => puzzle.tiles.indexOf(letter);
const DOG = [at('d'), at('o'), at('g')];

type Props = Parameters<typeof UnscrambleView>[0];
const view = (o: Partial<Props> = {}) => {
  const props: Props = {
    ...{ card, puzzle, placed: [], onPlace: vi.fn(), onRemove: vi.fn(), onCheck: vi.fn() },
    ...{ onNext: () => {}, ...o },
  };
  // elements() re-invokes function components, so expand once and search that list.
  return { props, els: elements(<UnscrambleView {...props} />) };
};
const labelled = (els: ElementNode[], label: string) =>
  els.find((el) => el.type === 'button' && el.props['aria-label'] === label);
const named = (els: ElementNode[], name: string) => els.filter((el) => classes(el).includes(name));
const buttonText = (els: ElementNode[], words: string) =>
  els.find((el) => el.type === 'button' && text(el.props.children) === words);

describe('the question (plan step 2)', () => {
  // M13 13.4: Spell the word asks the meaning (was the front).
  it('shows the meaning as the focus target, and the instruction', () => {
    const { els } = view();
    const front = els.find((el) => el.props['data-focus'] === 'question')!;
    expect(text(front.props.children)).toBe('dog, hound');
    expect(text(els)).toContain('Tap the letters to spell the word.'); // M13 13.4: shown as Spell the word
  });
});

describe('tiles and slots (plan step 2; Gate 0 Q3)', () => {
  it('labels each tray tile "Letter …" and places it on a tap', () => {
    const { els, props } = view();
    (labelled(els, 'Letter o')!.props.onClick as () => void)();
    expect(props.onPlace).toHaveBeenCalledWith(at('o'));
  });

  it('labels a filled slot "Remove …" and sends it back on a tap', () => {
    const { els, props } = view({ placed: [at('d'), at('o')] });
    (labelled(els, 'Remove o')!.props.onClick as () => void)();
    expect(props.onRemove).toHaveBeenCalledWith(1);
  });

  // plan step 3 "A placed tile pops in (motion-pop ...; already off under Reduce Motion)"
  it('pops a placed tile into its slot', () => {
    expect(classes(labelled(view({ placed: [at('d')] }).els, 'Remove d')!)).toContain('motion-pop');
  });

  // Review round 1: the round focuses [data-focus="tile"] after a tap; only tiles left carry it.
  it('marks only the tiles left as focus targets', () => {
    const { els } = view({ placed: [at('d')] });
    const targets = named(els, 'unscramble__tile').filter(
      (el) => el.props['data-focus'] === 'tile',
    );
    expect(targets.map((el) => text(el.props.children)).sort()).toEqual(['g', 'o']);
  });

  it('hides a placed tray tile from VoiceOver and taps, keeping its place', () => {
    const { els } = view({ placed: [at('d')] });
    const tile = named(els, 'unscramble__tile').find((el) => text(el.props.children) === 'd')!;
    expect(tile.props['aria-hidden']).toBeTruthy();
    expect(tile.props.disabled).toBeTruthy();
    expect(named(els, 'unscramble__tile')).toHaveLength(3);
  });

  it('reads the word so far in a live line, empty slots left out', () => {
    const { els } = view({ placed: [at('d'), at('o')] });
    const live = els.find((el) => el.props.role === 'status' && /so far/.test(text(el)))!;
    expect(text(live.props.children)).toBe('Your answer so far: do');
  });

  it('groups the slots by word', () => {
    const toGo = puzzleFor('to go', 'seed');
    const { els } = view({ card: { ...card, back: 'to go' }, puzzle: toGo });
    expect(named(els, 'unscramble__word')).toHaveLength(2);
  });
});

describe('Check and the result (plan step 2; Gate 0 Q3 "one check")', () => {
  it('shows no Check until every slot is filled', () => {
    expect(buttonText(view({ placed: DOG.slice(0, 2) }).els, 'Check')).toBeUndefined();
  });

  it('shows Check once full, which checks', () => {
    const { els, props } = view({ placed: DOG });
    (buttonText(els, 'Check')!.props.onClick as () => void)();
    expect(props.onCheck).toHaveBeenCalledOnce();
  });

  it('a right check says "Correct!" and offers no second Check', () => {
    const { els } = view({ placed: DOG, result: 'right' });
    expect(text(els)).toContain('Correct!');
    expect(buttonText(els, 'Check')).toBeUndefined();
  });

  it('a wrong check shows the whole back and shakes the slots', () => {
    const { els } = view({ placed: [at('g'), at('o'), at('d')], result: 'wrong' });
    expect(text(els)).toContain('Not quite — the answer is dog, hound');
    expect(classes(named(els, 'unscramble__slots')[0])).toContain('motion-shake');
  });
});
