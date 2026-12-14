/**
 * The app's name and icon across the top of every screen. index.html carries the same markup as
 * its launch skeleton (a test keeps the two identical), so Preact reuses those nodes on first
 * render and the bar never redraws.
 */
export function TopBar() {
  return (
    <header class="top-bar">
      <h1 class="top-bar__title">
        <img
          class="top-bar__icon"
          src={`${import.meta.env.BASE_URL}icon.svg`}
          alt=""
          width={32}
          height={32}
        />
        Ripple
      </h1>
    </header>
  );
}
