// The app's day runs from local midnight to local midnight (device clock and time zone), so a
// daylight-saving day is 23 or 25 hours long.

/** Epoch ms of the next local midnight after `now`. */
export function nextLocalMidnight(now: number): number {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

/** The local calendar day of `now`, as YYYY-MM-DD. */
export function localDayKey(now: number): string {
  const date = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
