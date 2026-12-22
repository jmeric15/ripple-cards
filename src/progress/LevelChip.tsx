import { LEVEL_NAMES, levelCss, type Level } from '../schedule/stage';

/** A word's level: a dot in the level's colour and its name, after the word if given. */
export function LevelChip({ level, word }: { level: Level; word?: string }) {
  return (
    <span class={`level-chip level-chip--${levelCss(level)}`}>
      <span class="level-chip__dot" aria-hidden="true" />
      {word !== undefined && (
        <>
          {word}
          <span aria-hidden="true"> · </span>
          <span class="visually-hidden">, </span>
        </>
      )}
      {LEVEL_NAMES[level - 1]}
    </span>
  );
}
