import { appleSplashScreenSizes, type AppleDeviceName } from '@vite-pwa/assets-generator/config';
import { describe, expect, it } from 'vitest';
import { ICON_BACKGROUND, iconPreset } from './iconPreset';

type Size = { width: number; height: number };
const key = ({ width, height }: Size): string => `${width}x${height}`;
const uniqueKeys = (sizes: Size[]): string[] => [...new Set(sizes.map(key))].sort();

// The spec source is the generator's own device table: every iPhone it knows, no iPad or iPod.
const IPHONE_SIZES = uniqueKeys(
  (Object.keys(appleSplashScreenSizes) as AppleDeviceName[])
    .filter((name) => name.startsWith('iPhone'))
    .map((name) => appleSplashScreenSizes[name]),
);

const splash = () => iconPreset.appleSplashScreens;

describe('iPhone launch images', () => {
  // request.md M2 step 1 "the launch screen"; PR 6 plan item "launch images capped to iPhone sizes";
  // plan.md:15 createAppleSplashScreens(..., IPHONES).
  it('configures apple splash screens in the icon preset', () => {
    expect(splash()).toBeDefined();
  });

  // plan.md:15 "IPHONES = AllAppleDeviceNames filtered to names starting 'iPhone' (no iPads, no iPod)".
  it('covers exactly the iPhone screen sizes, nothing larger or older', () => {
    expect(uniqueKeys(splash()?.sizes ?? [])).toEqual(IPHONE_SIZES);
  });

  // request.md carried note "set background from the palette"; plan.md:8,15 background ICON_BACKGROUND.
  it('fills the launch screen with the icon background, not white', () => {
    expect(splash()?.resizeOptions?.background).toBe(ICON_BACKGROUND);
  });

  // plan.md:7,15 one set for both themes: no dark set (it would double the precache size).
  it('generates no separate dark set', () => {
    expect(splash()).toBeDefined();
    expect(splash()?.darkResizeOptions).toBeUndefined();
  });

  // Unsettled: plan.md:15 says padding 0.6. Only "more than the generator's default 0.3" (plan.md:8)
  // is asserted, so the brain sits small and centred rather than in the default framing.
  it('pads the brain more than the generator default', () => {
    expect(splash()?.padding).toBeGreaterThan(0.3);
  });
});
