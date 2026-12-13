/** Why a Safari tab can't change the Home Screen app's data; `what` and `verb` name the action. */
export function NotInstalled({ what, verb }: { what: string; verb: string }) {
  return (
    <div class="card">
      <p>
        Safari and the Home Screen app keep separate storage, so {what} wouldn't appear in the app.
        Add Ripple to your Home Screen and {verb} there.
      </p>
    </div>
  );
}
