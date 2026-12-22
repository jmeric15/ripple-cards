import type { ComponentChildren } from 'preact';
interface ProgressRingProps {
  /** Fraction done, 0 to 1. Values outside are clamped; NaN counts as 0. */
  value: number;
  size?: number;
  stroke?: number;
  /** Shown in the middle and used as the ring's accessible name; defaults to the percentage. */
  label?: string;
  /** Shown in the middle in place of the label, which stays the ring's accessible name. */
  children?: ComponentChildren;
}

const clampFraction = (value: number) =>
  Number.isNaN(value) ? 0 : Math.min(1, Math.max(0, value));

/** A ring's geometry for `value` (clamped as for ProgressRing): the arc is dashed `circumference`
 * long and offset so only `value` of it shows. */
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

/** A circular progress indicator: a track with an arc that grows clockwise from the top. */
export function ProgressRing({
  value,
  size = 96,
  stroke = 10,
  label,
  children,
}: ProgressRingProps) {
  const fraction = clampFraction(value);
  const percent = Math.round(fraction * 100);
  const { radius, circumference, offset, centre } = ringArc(value, size, stroke);
  return (
    <div
      class="progress-ring"
      role="progressbar"
      aria-label={label ?? 'Progress'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      style={{ width: `${size}px`, height: `${size}px` }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          class="progress-ring__track"
          cx={centre}
          cy={centre}
          r={radius}
          stroke-width={stroke}
        />
        <circle
          class="progress-ring__arc"
          cx={centre}
          cy={centre}
          r={radius}
          stroke-width={stroke}
          stroke-dasharray={circumference}
          stroke-dashoffset={offset}
          transform={`rotate(-90 ${centre} ${centre})`}
        />
      </svg>
      {children ?? <span class="progress-ring__label">{label ?? `${percent}%`}</span>}
    </div>
  );
}
