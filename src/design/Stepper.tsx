interface StepperProps<T extends number> {
  /** Id of the visible label that names the group. */
  labelledBy: string;
  /** Space-separated ids of the hint lines VoiceOver reads after the name. */
  describedBy: string;
  value: T;
  /** The values − and + step through, in order. */
  values: readonly T[];
  /** Shown after the value, as in "15 min". */
  unit: string;
  /** Shown over the value, as "Regular" over "15 min". */
  name: (value: T) => string;
  onChange: (value: T) => void;
}

/** − value +: one tap moves to the neighbouring value in `values`. */
export function Stepper<T extends number>(props: StepperProps<T>) {
  const { labelledBy, describedBy, value, values, unit, name, onChange } = props;
  const at = values.indexOf(value);
  // aria-disabled rather than disabled: a button that disables itself under the finger drops
  // keyboard focus to the page.
  const step = (label: string, glyph: string, next: T | undefined) => (
    <button
      type="button"
      class="stepper__button"
      aria-label={label}
      aria-disabled={next === undefined}
      onClick={() => next !== undefined && onChange(next)}
    >
      <span aria-hidden="true">{glyph}</span>
    </button>
  );
  return (
    <div class="stepper" role="group" aria-labelledby={labelledBy} aria-describedby={describedBy}>
      {step('Decrease', '−', at > 0 ? values[at - 1] : undefined)}
      <output class="stepper__value" aria-live="polite">
        <span class="stepper__name">{name(value)}</span> {value} {unit}
      </output>
      {step('Increase', '+', at < values.length - 1 ? values[at + 1] : undefined)}
    </div>
  );
}
