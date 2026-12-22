import { LEVEL_NAMES, levelCss, type Level } from '../schedule/stage';

/** A word's level: a dot in the level's colour and its name. */
export function LevelChip({ level }: { level: Level }) {
  return (
    <span class={`level-chip level-chip--${levelCss(level)}`}>
      <span class="level-chip__dot" aria-hidden="true" />
      {LEVEL_NAMES[level - 1]}
    </span>
  );
}
