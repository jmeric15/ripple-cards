import type { TargetedEvent } from 'preact';

interface FilePickerProps {
  label: string;
  accept: string;
  onPick: (file: File) => void;
  disabled?: boolean;
  secondary?: boolean;
}

/** A button that opens the file picker and hands over the chosen file. */
export function FilePicker({ label, accept, onPick, disabled, secondary }: FilePickerProps) {
  const pick = (event: TargetedEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = ''; // so picking the same (edited) file again fires `change` again
    if (file) onPick(file);
  };
  const look = secondary ? 'btn btn--secondary' : 'btn';
  return (
    <label class={disabled ? `${look} btn--disabled` : look}>
      {label}
      <input
        type="file"
        accept={accept}
        class="visually-hidden"
        disabled={disabled}
        onChange={pick}
      />
    </label>
  );
}
