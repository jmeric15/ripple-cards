import { studiable } from '../decks/deck';
import { plural } from '../import/ImportScreen';
import type { StoredCard } from '../storage/db';
import { slippingWords } from '../today/rounds';

/** The list shows this many words, then "and N more". */
export const SLIP_SHOWN = 10;

/**
 * Stats' Words that keep slipping: the words Practise weak words starts with, over `cards` (the
 * deck picked) without a paused deck's, as Practise leaves those out.
 */
export function SlippingWords(props: { title: string; cards: StoredCard[]; paused: string[] }) {
  const words = slippingWords(studiable(props.cards, props.paused));
  let empty = 'No word has slipped twice yet.';
  if (slippingWords(props.cards).length > 0) {
    empty = 'Words in paused decks are left out, as Practise leaves them out.';
  }
  const more = words.length - SLIP_SHOWN;
  return (
    <section class="card stats-card">
      <h3>{props.title}</h3>
      {words.length === 0 ? (
        <p class="muted">{empty}</p>
      ) : (
        <>
          <ol class="slipping">
            {words.slice(0, SLIP_SHOWN).map((card) => (
              <li key={card.key} class="slipping__row">
                {/* Hidden commas, so VoiceOver pauses between the parts (as LevelChip). */}
                <span class="slipping__word">{card.front}</span>
                <span class="visually-hidden">, </span>
                <span class="slipping__back muted">{card.back}</span>
                <span class="visually-hidden">, </span>
                <span class="slipping__count">{plural(card.schedule!.lapses, 'slip')}</span>
              </li>
            ))}
          </ol>
          {more > 0 && <p class="muted">{`and ${more} more`}</p>}
          <p class="muted">
            A slip is a miss after a word&rsquo;s first answer. Practise weak words starts with
            these.
          </p>
        </>
      )}
    </section>
  );
}
