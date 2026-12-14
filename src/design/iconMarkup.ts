// For markup tests: an optional decorative <Icon> before a button's label, so a regex on the
// label still finds the button (the icon is aria-hidden; the label stays its accessible name).
export const OPTIONAL_ICON = String.raw`(?:<svg\b[^>]*aria-hidden="true"[^>]*>.*?</svg>)?`;
