interface StepperProps {
  /** Id of the visible label that names the group. */
  labelledBy: string;
  /** Id of the hint VoiceOver reads after the name. */
  describedBy: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

/** − value +: one step per tap, within min…max. */
export function Stepper({ labelledBy, describedBy, value, min, max, onChange }: StepperProps) {
  // aria-disabled rather than disabled: a button that disables itself under the finger drops
  // keyboard focus to the page.
  const step = (label: string, glyph: string, next: number, atEnd: boolean) => (
    <button
      type="button"
      class="stepper__button"
      aria-label={label}
      aria-disabled={atEnd}
      onClick={() => !atEnd && onChange(next)}
    >
      <span aria-hidden="true">{glyph}</span>
    </button>
  );
  return (
    <div class="stepper" role="group" aria-labelledby={labelledBy} aria-describedby={describedBy}>
      {step('Decrease', '−', value - 1, value <= min)}
      <output class="stepper__value" aria-live="polite">
        {value}
      </output>
      {step('Increase', '+', value + 1, value >= max)}
    </div>
  );
}
