/** A cheap guess at a card's seconds, by stage: rows show it in whole minutes, rounded up. */
export const SECONDS = {
  review: 8,
  unscramble: 12,
  sentence: 15,
  hint: 12,
  gap: 15,
  typing: 15,
  new: 20,
} as const;
