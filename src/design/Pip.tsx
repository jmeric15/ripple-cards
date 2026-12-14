import type { JSX } from 'preact';

export type PipPose = 'happy' | 'cheering' | 'sleepy' | 'proud' | 'encouraging';

interface PipProps {
  pose: PipPose;
  /** Width and height in pixels; the drawing scales from a 120-unit square. */
  size?: number;
  /** Plays the pose's reaction, if it has one (none with Reduce Motion). */
  animate?: boolean;
}

const BODY = 'var(--color-pip-body)';
const EDGE = 'var(--color-pip-edge)';
const INK = 'var(--color-pip-ink)';
const CHEEK = 'var(--color-pip-cheek)';
const SHINE = 'var(--color-pip-shine)';
// Marks off Pip's body sit on the page, so they take theme-aware colours.
const SPARKLE = 'var(--color-sparkle)';
const Z = 'var(--color-text)';
// The same soft blush as public/icon.svg.
const CHEEK_OPACITY = 0.55;

// The brain is drawn in public/icon.svg's 124×102 units, then shrunk into the lower part of the
// square, leaving room above and beside it for arms, sparkles and the "z".
const BRAIN_PLACE = 'translate(12 28) scale(0.8)';

/** Each pose's reaction when animated; poses without one stay still. */
const REACTIONS: Partial<Record<PipPose, string>> = {
  cheering: 'pip--bounce',
  proud: 'pip--nod',
  encouraging: 'pip--tilt',
};

const line = (stroke: string, width: number) => ({
  fill: 'none',
  stroke,
  'stroke-width': width,
  'stroke-linecap': 'round' as const,
  'stroke-linejoin': 'round' as const,
});

// Arms sit outside the brain, so they're drawn in the square's own units (no transform).
const arm = (d: string) => <path data-part="arm" {...line(EDGE, 6)} d={d} />;
const LEFT_DOWN = 'M22 84Q13 90 16 100';
const RIGHT_DOWN = 'M98 84Q107 90 104 100';
const LEFT_UP = 'M17 70Q7 58 11 42';
const RIGHT_UP = 'M103 70Q113 58 109 42';

// A four-point star centred on (x, y).
const sparkle = (x: number, y: number, r: number) => (
  <path
    data-part="sparkle"
    fill={SPARKLE}
    d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`}
  />
);

const OPEN_EYES = (
  <>
    <g fill={INK}>
      <circle cx={45} cy={56} r={6.5} />
      <circle cx={75} cy={56} r={6.5} />
    </g>
    <g fill={SHINE}>
      <circle cx={47.5} cy={53.5} r={2.2} />
      <circle cx={77.5} cy={53.5} r={2.2} />
    </g>
  </>
);

interface PoseParts {
  /** Drawn on the brain, in its own units. */
  face: JSX.Element;
  /** Drawn around the brain, in the square's units. */
  around: JSX.Element;
}

const POSE_PARTS: Record<PipPose, PoseParts> = {
  happy: {
    face: (
      <>
        {OPEN_EYES}
        <path {...line(INK, 3.5)} d="M51 67q9 8 18 0" />
      </>
    ),
    around: (
      <>
        {arm(LEFT_DOWN)}
        {arm(RIGHT_DOWN)}
      </>
    ),
  },
  cheering: {
    face: (
      <>
        {OPEN_EYES}
        <path fill={INK} d="M49 66q11 14 22 0z" />
      </>
    ),
    around: (
      <>
        {arm(LEFT_UP)}
        {arm(RIGHT_UP)}
        {sparkle(14, 20, 7)}
        {sparkle(106, 18, 7)}
        {sparkle(60, 12, 4.5)}
      </>
    ),
  },
  sleepy: {
    face: (
      <>
        <path {...line(INK, 3.5)} d="M39 56q6 5 12 0M69 56q6 5 12 0" />
        <ellipse fill={INK} cx={60} cy={70} rx={4} ry={3} />
      </>
    ),
    around: (
      <>
        {arm(LEFT_DOWN)}
        {arm(RIGHT_DOWN)}
        <path data-part="z" {...line(Z, 2.4)} d="M92 9H101L92 19H101M105 2H110L105 8H110" />
      </>
    ),
  },
  // A right answer: eyes shut with pleasure and a wide grin.
  proud: {
    face: (
      <>
        <path {...line(INK, 3.5)} d="M39 58q6-8 12 0M69 58q6-8 12 0" />
        <path {...line(INK, 3.5)} d="M47 65q13 13 26 0" />
      </>
    ),
    around: (
      <>
        {arm(LEFT_DOWN)}
        {arm(RIGHT_DOWN)}
      </>
    ),
  },
  // A wrong answer: kind, raised brows, a small smile and a wave that says "next one".
  encouraging: {
    face: (
      <>
        <path {...line(INK, 3)} d="M37 45L49 41M83 45L71 41" />
        {OPEN_EYES}
        <path {...line(INK, 3.5)} d="M53 68q7 5 14 0" />
      </>
    ),
    around: (
      <>
        {arm(LEFT_DOWN)}
        {arm(RIGHT_UP)}
      </>
    ),
  },
};

/** Pip, Ripple's brain mascot, in one of his poses. Colours come from the design tokens. */
export function Pip({ pose, size = 120, animate }: PipProps) {
  const { face, around } = POSE_PARTS[pose];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      class={animate ? REACTIONS[pose] : undefined}
      role="img"
      aria-label={`Pip the brain, ${pose}`}
    >
      {around}
      <g transform={BRAIN_PLACE}>
        <path
          fill={BODY}
          stroke={EDGE}
          stroke-width={3}
          d="M60 14c-8-10-26-10-32 0-12-2-22 8-18 20-10 6-10 22 0 28-4 12 6 24 18 22 4 10 20 12 26 4 3 2 9 2 12 0 6 8 22 6 26-4 12 2 22-10 18-22 10-6 10-22 0-28 4-12-6-22-18-20-6-10-24-10-32 0z"
        />
        <path
          {...line(EDGE, 3)}
          d="M60 16v18M34 24q8 6 4 16M86 24q-8 6-4 16M22 46q8-2 12 6M98 46q-8-2-12 6M30 82q4-8 12-6M90 82q-4-8-12-6"
        />
        <g fill={CHEEK} opacity={CHEEK_OPACITY}>
          <circle cx={34} cy={66} r={6} />
          <circle cx={86} cy={66} r={6} />
        </g>
        {face}
      </g>
    </svg>
  );
}
