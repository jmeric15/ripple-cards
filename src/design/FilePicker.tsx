import type { TargetedEvent } from 'preact';

interface FilePickerProps {
  label: string;
  accept: string;
  onPick: (file: File) => void;
  disabled?: boolean;
  secondary?: boolean;
  /** Full width: the one action of its card. */
  block?: boolean;
  /** Not the installed app: notes that the file stays in this browser. */
  inBrowserTab?: boolean;
  /** The id of a message about the picked file, such as its form's error. */
  describedBy?: string;
}

/** A button that opens the file picker and hands over the chosen file. */
export function FilePicker(props: FilePickerProps) {
  const { label, accept, onPick, disabled, secondary, block, inBrowserTab, describedBy } = props;
  const pick = (event: TargetedEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = ''; // so picking the same (edited) file again fires `change` again
    if (file) onPick(file);
  };
  const look = ['btn', secondary && 'btn--secondary', block && 'btn--block']
    .filter(Boolean)
    .join(' ');
  return (
    <>
      {inBrowserTab && (
        <p class="file-picker__note">
          Ripple is open in a browser tab, so what you import or restore here stays in this browser,
          which may clear it if the site goes unused for a while. The installed app (Add to Home
          Screen) keeps its own.
        </p>
      )}
      <label class={disabled ? `${look} btn--disabled` : look}>
        {label}
        <input
          type="file"
          accept={accept}
          class="visually-hidden"
          disabled={disabled}
          aria-describedby={describedBy}
          onChange={pick}
        />
      </label>
    </>
  );
}
