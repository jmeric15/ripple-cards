// The app's day runs from local midnight to local midnight (device clock and time zone), so a
// daylight-saving day is 23 or 25 hours long.

/** Throws a RangeError unless `now` is a finite epoch-ms time (NaN would hide a card for good). */
export function assertTime(now: number): void {
  if (!Number.isFinite(now)) throw new RangeError(`Expected a time in epoch ms, got ${now}`);
}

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
