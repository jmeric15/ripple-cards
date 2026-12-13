const PIECES = 24;
const COLOURS = ['primary', 'secondary', 'accent', 'progress'];

/**
 * A one-shot burst of confetti over the whole screen. Positions and delays come from each
 * piece's index rather than randomness, so every render is the same.
 */
export function Confetti() {
  return (
    <div class="confetti" aria-hidden="true">
      {Array.from({ length: PIECES }, (_, i) => (
        <span
          key={i}
          style={{
            '--x': `${((i * 37) % 100) + 0.5}%`,
            '--delay': `${(i % 6) * 60}ms`,
            '--colour': `var(--color-${COLOURS[i % COLOURS.length]})`,
          }}
        />
      ))}
    </div>
  );
}
