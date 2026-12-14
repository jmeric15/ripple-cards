interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Id of the visible label that names the switch. */
  labelledBy: string;
  /** Id of the hint VoiceOver reads after the name and state. */
  describedBy: string;
}

/** An on/off switch; on reads by the knob's side as well as the fill. */
export function Switch({ checked, onChange, labelledBy, describedBy }: SwitchProps) {
  return (
    <button
      type="button"
      class="switch"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onClick={() => onChange(!checked)}
    >
      <span class="switch__knob" aria-hidden="true" />
    </button>
  );
}
