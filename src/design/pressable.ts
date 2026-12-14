/** Lets iOS Safari show `:active` press states: it applies them only once a touchstart listener exists. */
export const enablePressStates = (doc: Pick<Document, 'addEventListener'>): void => {
  // Passive, so scrolling never waits on it.
  doc.addEventListener('touchstart', () => {}, { passive: true });
};
