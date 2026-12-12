import { fontStack, motion, palette, radius, space, typeScale } from './tokens';

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

const declarations = (prefix: string, values: Record<string, string>) =>
  Object.entries(values)
    .map(([name, value]) => `--${prefix}-${kebab(name)}: ${value};`)
    .join('');

/** The design tokens as CSS custom properties, with the dark palette under prefers-color-scheme. */
export function tokensToCss(): string {
  const root = [
    declarations('color', palette.light),
    declarations('text', typeScale),
    declarations('space', space),
    declarations('radius', radius),
    declarations('motion', motion),
    `--font-rounded: ${fontStack};`,
  ].join('');
  return (
    `:root{color-scheme:light dark;${root}}` +
    `@media (prefers-color-scheme: dark){:root{${declarations('color', palette.dark)}}}`
  );
}
