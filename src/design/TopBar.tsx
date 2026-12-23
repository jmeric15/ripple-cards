/**
 * The app's name and icon across the top of every screen but Today (and Welcome), drawn inside the
 * screen's sliding layer by ScreenFrame.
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
