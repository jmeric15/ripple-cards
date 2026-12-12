/** True in the Home Screen app, whose storage is separate from Safari's. */
export function isInstalledApp(win: Window = window): boolean {
  // `navigator.standalone` is iOS's older, non-standard flag.
  const legacy = (win.navigator as Navigator & { standalone?: boolean }).standalone;
  return win.matchMedia('(display-mode: standalone)').matches || legacy === true;
}
