const HEX6 = /^#[0-9a-f]{6}$/i;

/**
 * WCAG 2.2 relative luminance of an sRGB colour, 0 (black) to 1 (white).
 * Throws on anything but #rrggbb, so a token typo fails its contrast test loudly.
 */
export const luminance = (hex: string): number => {
  if (!HEX6.test(hex)) throw new Error(`Expected a #rrggbb colour, got "${hex}"`);
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2.2 contrast ratio of two #rrggbb colours, 1 to 21, whichever order they come in. */
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
