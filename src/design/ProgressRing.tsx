const clampFraction = (value: number) =>
  Number.isNaN(value) ? 0 : Math.min(1, Math.max(0, value));

/** A ring's geometry for `value` (clamped to 0–1; NaN counts as 0): the arc is dashed
 * `circumference` long and offset so only `value` of it shows. Drawn by the path's now node. */
export function ringArc(value: number, size: number, stroke: number) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return {
    radius,
    circumference,
    offset: circumference * (1 - clampFraction(value)),
    centre: size / 2,
  };
}
