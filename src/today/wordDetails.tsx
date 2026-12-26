import { CardPicture } from '../cards/CardPicture';
import { wordOf } from '../cards/reverse';
import type { StoredCard } from '../storage/db';

/**
 * What shows with a word's answer: its picture (when the view puts it here), example and notes. A
 * function, not a component, so the lines stay in the view's own element tree.
 */
export const wordDetails = (card: StoredCard, picture?: string, example = true) => (
  <>
    <CardPicture url={picture} meaning={wordOf(card).back} />
    {example && card.example && <p>{card.example}</p>}
    {card.notes && <p class="muted">{card.notes}</p>}
  </>
);
