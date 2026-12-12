import type { JSX } from 'preact';

export type PipPose = 'happy' | 'cheering' | 'sleepy';

interface PipProps {
  pose: PipPose;
  /** Width and height in pixels; the drawing scales from a 120-unit square. */
  size?: number;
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

const POSES: Record<PipPose, PoseParts> = {
  happy: {
    eyes: (
      <g fill={INK}>
        <circle cx={50} cy={42} r={3.2} />
        <circle cx={70} cy={42} r={3.2} />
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
    eyes: <path {...line(INK, 2.4)} d="M46 43Q50 37 54 43M66 43Q70 37 74 43" />,
    front: (
      <g>
        {sparkle(14, 26, 7)}
        {sparkle(106, 24, 7)}
        {sparkle(108, 50, 4.5)}
      </g>
    ),
  },
  sleepy: {
    eyes: <path {...line(INK, 2.4)} d="M46 42Q50 46 54 42M66 42Q70 46 74 42" />,
    front: (
      <>
        <rect {...furShape} x={40} y={80} width={40} height={11} rx={5.5} />
        <path data-part="z" {...line(Z, 2.4)} d="M92 8h9l-9 10h9M105 0.5h5l-5 6h5" />
      </>
    ),
  },
};

/** Pip, Ripple's otter mascot, in one of his poses. Colours come from the design tokens. */
export function Pip({ pose, size = 120 }: PipProps) {
  const { behind, eyes, front } = POSES[pose];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role="img"
      aria-label={`Pip the otter, ${pose}`}
    >
      <path {...line(INK, 14)} d="M80 100Q108 98 104 70" />
      <path {...line(FUR, 10)} d="M80 100Q108 98 104 70" />
      {behind}
      <ellipse {...furShape} cx={60} cy={84} rx={30} ry={28} />
      <ellipse fill={BELLY} cx={60} cy={90} rx={18} ry={18} />
      <ellipse {...furShape} cx={46} cy={111} rx={9} ry={5} />
      <ellipse {...furShape} cx={74} cy={111} rx={9} ry={5} />
      <circle {...furShape} cx={38} cy={27} r={7} />
      <circle {...furShape} cx={82} cy={27} r={7} />
      <circle {...furShape} cx={60} cy={46} r={26} />
      <circle fill={BELLY} cx={38} cy={27} r={3} />
      <circle fill={BELLY} cx={82} cy={27} r={3} />
      <ellipse fill={BELLY} cx={60} cy={56} rx={14} ry={10} />
      <ellipse fill={INK} cx={60} cy={51} rx={4.5} ry={3} />
      <path {...line(INK, 1.6)} d="M55 57Q57.5 60 60 57Q62.5 60 65 57" />
      <path {...line(INK, 1.2)} d="M45 52L37 50M45 56L37 57M75 52L83 50M75 56L83 57" />
      <circle fill="var(--color-primary)" cx={41} cy={62} r={3.5} />
      <circle fill="var(--color-primary)" cx={79} cy={62} r={3.5} />
      {eyes}
      {front}
    </svg>
  );
}
