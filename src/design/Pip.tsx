import type { JSX } from 'preact';

export type PipPose = 'happy' | 'cheering' | 'sleepy';

interface PipProps {
  pose: PipPose;
  /** Width and height in pixels; the drawing scales from a 120-unit square. */
  size?: number;
  /** Hops for the day-complete celebration (none with Reduce Motion). */
  animate?: boolean;
}

const FUR = 'var(--color-pip-fur)';
const BELLY = 'var(--color-pip-belly)';
const INK = 'var(--color-pip-ink)';
// Marks off Pip's body sit on the page, so they take theme-aware colours.
const SPARKLE = 'var(--color-sparkle)';
const Z = 'var(--color-text)';

// The ink outline keeps fur-on-fur shapes (arms, ears) apart, like a sticker.
const furShape = { fill: FUR, stroke: INK, 'stroke-width': 2 };
const line = (stroke: string, width: number) => ({
  fill: 'none',
  stroke,
  'stroke-width': width,
  'stroke-linecap': 'round' as const,
  'stroke-linejoin': 'round' as const,
});

// A four-point star centred on (x, y).
const sparkle = (x: number, y: number, r: number) => (
  <path
    data-part="sparkle"
    fill={SPARKLE}
    d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`}
  />
);

interface PoseParts {
  /** Drawn before the body, so it seems to come from behind it. */
  behind?: JSX.Element;
  eyes: JSX.Element;
  /** Drawn last, over the belly. */
  front?: JSX.Element;
}

const POSE_PARTS: Record<PipPose, PoseParts> = {
  happy: {
    eyes: (
      <g fill={INK}>
        <circle cx={49} cy={41} r={3.2} />
        <circle cx={71} cy={41} r={3.2} />
      </g>
    ),
    // Paws held together at the chest, the way otters hold things.
    front: (
      <g {...furShape}>
        <ellipse cx={51} cy={80} rx={7} ry={5} />
        <ellipse cx={69} cy={80} rx={7} ry={5} />
      </g>
    ),
  },
  cheering: {
    behind: (
      <g {...furShape}>
        <ellipse cx={29} cy={60} rx={6.5} ry={15} transform="rotate(-30 29 60)" />
        <ellipse cx={91} cy={60} rx={6.5} ry={15} transform="rotate(30 91 60)" />
      </g>
    ),
    eyes: <path {...line(INK, 2.4)} d="M45 42Q49 36 53 42M67 42Q71 36 75 42" />,
    front: (
      <g>
        {sparkle(14, 26, 7)}
        {sparkle(106, 24, 7)}
        {sparkle(108, 50, 4.5)}
      </g>
    ),
  },
  sleepy: {
    eyes: <path {...line(INK, 2.4)} d="M45 41Q49 45 53 41M67 41Q71 45 75 41" />,
    front: (
      <>
        <rect {...furShape} x={40} y={80} width={40} height={11} rx={5.5} />
        <path data-part="z" {...line(Z, 2.4)} d="M92 9h9l-9 10h9M105 2h5l-5 6h5" />
      </>
    ),
  },
};

/** Pip, Ripple's otter mascot, in one of his poses. Colours come from the design tokens. */
export function Pip({ pose, size = 120, animate }: PipProps) {
  const { behind, eyes, front } = POSE_PARTS[pose];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      class={animate ? 'pip--bounce' : undefined}
      role="img"
      aria-label={`Pip the otter, ${pose}`}
    >
      <path {...furShape} d="M80 104Q104 104 108 80Q110 71 103 74Q100 94 80 93Z" />
      {behind}
      <ellipse {...furShape} cx={60} cy={84} rx={28} ry={28} />
      <ellipse fill={BELLY} cx={60} cy={90} rx={17} ry={18} />
      <ellipse {...furShape} cx={47} cy={111} rx={9} ry={5} />
      <ellipse {...furShape} cx={73} cy={111} rx={9} ry={5} />
      <circle {...furShape} cx={35} cy={32} r={5} />
      <circle {...furShape} cx={85} cy={32} r={5} />
      <ellipse {...furShape} cx={60} cy={46} rx={28} ry={22} />
      {/* Otters have small, low ears and a broad muzzle with two whisker pads. */}
      <circle fill={BELLY} cx={54} cy={55} r={7.5} />
      <circle fill={BELLY} cx={66} cy={55} r={7.5} />
      <ellipse fill={INK} cx={60} cy={50} rx={5} ry={3.5} />
      <path {...line(INK, 1.6)} d="M57 58Q60 61 63 58" />
      <circle fill="var(--color-primary)" cx={42} cy={60} r={3} />
      <circle fill="var(--color-primary)" cx={78} cy={60} r={3} />
      <path {...line(INK, 1.2)} d="M47 53L38 50M47 57L38 58M73 53L82 50M73 57L82 58" />
      {eyes}
      {front}
    </svg>
  );
}
