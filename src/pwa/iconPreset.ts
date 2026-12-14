import {
  AllAppleDeviceNames,
  createAppleSplashScreens,
  defaultSplashScreenName,
  minimal2023Preset,
  type Preset,
} from '@vite-pwa/assets-generator/config';
import { palette } from '../design/tokens';

/** The app icon's background; public/icon.svg draws its full-bleed square in this colour. */
export const ICON_BACKGROUND = palette.light.secondaryEdge;

const fullBleed = {
  padding: 0,
  resizeOptions: { fit: 'contain', background: ICON_BACKGROUND },
} as const;

// iPhones only: the app is a phone app, and every iPad size would add launch images to precache.
const IPHONES = AllAppleDeviceNames.filter((name) => name.startsWith('iPhone'));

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
  // The launch is the icon's teal with the brain centred, in light and dark alike: a brand screen
  // rather than an inverted one. No darkResizeOptions, so no second (identical) dark set.
  appleSplashScreens: createAppleSplashScreens(
    {
      padding: 0.6,
      resizeOptions: { fit: 'contain', background: ICON_BACKGROUND },
      png: { compressionLevel: 9, quality: 60 },
      // Without a dark set the generator names the files with no "light-" but still links to
      // "...-light-..." names; dropping the flag makes the links match the files.
      name: (landscape, size) => defaultSplashScreenName(landscape, size),
    },
    IPHONES,
  ),
};
