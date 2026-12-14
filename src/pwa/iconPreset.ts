import { minimal2023Preset, type Preset } from '@vite-pwa/assets-generator/config';
import { palette } from '../design/tokens';

/** The app icon's background; public/icon.svg draws its full-bleed square in this colour. */
export const ICON_BACKGROUND = palette.light.secondaryEdge;

const fullBleed = {
  padding: 0,
  resizeOptions: { fit: 'contain', background: ICON_BACKGROUND },
} as const;

/**
 * minimal-2023's icon sizes without its padding: that preset frames the apple and maskable icons
 * in 30% white, so the iPhone icon would be a small tile in a white border. icon.svg already keeps
 * the brain inside the maskable safe circle.
 */
export const iconPreset: Preset = {
  transparent: {
    ...minimal2023Preset.transparent,
    padding: 0,
    resizeOptions: { fit: 'contain', background: 'transparent' },
  },
  maskable: { ...minimal2023Preset.maskable, ...fullBleed },
  apple: { ...minimal2023Preset.apple, ...fullBleed },
};
