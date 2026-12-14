const PIECES = 24;
const COLOURS = ['primary', 'secondary', 'accent', 'progress'];
// How far a piece flies from the centre, in px.
const MIN_REACH = 84;
const REACH_SPREAD = 48;
// Sideways travel is squashed, so a ring near the screen's edge doesn't lose half its burst.
const SIDEWAYS = 0.6;

const oneDecimal = (n: number) => Math.round(n * 10) / 10;

/**
 * A one-shot burst of confetti from the centre of its positioned parent. Directions, reach and
 * delays come from each piece's index rather than randomness, so every render is the same.
 */
export function Confetti() {
  return (
    <div class="confetti" aria-hidden="true">
      {Array.from({ length: PIECES }, (_, i) => {
        const angle = (i / PIECES) * 2 * Math.PI;
        const reach = MIN_REACH + ((i * 7) % REACH_SPREAD);
        return (
          <span
            key={i}
            style={{
              '--dx': oneDecimal(Math.cos(angle) * reach * SIDEWAYS),
              '--dy': oneDecimal(Math.sin(angle) * reach),
              '--delay': `${(i % 6) * 40}ms`,
              '--colour': `var(--color-${COLOURS[i % COLOURS.length]})`,
            }}
          />
        );
      })}
    </div>
  );
}
