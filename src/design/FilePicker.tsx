import type { TargetedEvent } from 'preact';

interface FilePickerProps {
  label: string;
  accept: string;
  onPick: (file: File) => void;
  disabled?: boolean;
  secondary?: boolean;
  /** Not the installed app: notes that the file stays in this browser. */
  inBrowserTab?: boolean;
}

/** A button that opens the file picker and hands over the chosen file. */
export function FilePicker(props: FilePickerProps) {
  const { label, accept, onPick, disabled, secondary, inBrowserTab } = props;
  const pick = (event: TargetedEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = ''; // so picking the same (edited) file again fires `change` again
    if (file) onPick(file);
  };
  const look = secondary ? 'btn btn--secondary' : 'btn';
  return (
    <>
      {inBrowserTab && (
        <div class="card">
          <p>
            Ripple is open in a browser tab, so what you import or restore here stays in this
            browser, which may clear it if the site goes unused for a while. The installed app (Add
            to Home Screen) keeps its own.
          </p>
        </div>
      )}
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
    </>
  );
}
