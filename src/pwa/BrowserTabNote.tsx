/** Why a file opened in a browser tab doesn't reach the installed app; shown above the pickers. */
export function BrowserTabNote() {
  return (
    <div class="card">
      <p>
        Ripple is open in a browser tab, so what you import or restore here stays in this browser,
        which may clear it if the site goes unused for a while. The installed app (Add to Home
        Screen) keeps its own.
      </p>
    </div>
  );
}
