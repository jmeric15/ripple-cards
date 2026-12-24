interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Id of the visible label that names the switch. */
  labelledBy?: string;
  /** The switch's name when no one element names it (a list row: "Pause Spanish"). */
  label?: string;
  /** Id of the hint VoiceOver reads after the name and state. */
  describedBy?: string;
  /** data-* attributes, for focus to find the switch again. */
  data?: Record<`data-${string}`, string>;
}

/** An on/off switch; on reads by the knob's side as well as the fill. */
export function Switch({ checked, onChange, labelledBy, label, describedBy, data }: SwitchProps) {
  return (
    <button
      type="button"
      class="switch"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-label={label}
      aria-describedby={describedBy}
      {...data}
      onClick={() => onChange(!checked)}
    >
      <span class="switch__knob" aria-hidden="true" />
    </button>
  );
}
