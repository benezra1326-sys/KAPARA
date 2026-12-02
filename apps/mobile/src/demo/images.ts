import { DEMO_IMAGE_SCHEME } from './people';

/** Scheme used before the 02/12/2026 rename; still read until every stored URL is migrated. */
const LEGACY_SCHEME = 'kapara-demo://';
import { DEMO_IMAGES } from './images.generated';

/**
 * Resolves a photo URL to an image source. Demo photos use the private
 * `ziv-demo://` scheme (in the offline app and in the seeded database) and
 * are bundled with the app; every other URL is returned unchanged.
 *
 *   <Image source={photoSource(photo.url)} />
 */
const demoKey = (url: string) =>
  url.startsWith(DEMO_IMAGE_SCHEME) ? url.slice(DEMO_IMAGE_SCHEME.length)
    : url.startsWith(LEGACY_SCHEME) ? url.slice(LEGACY_SCHEME.length) : null;

export function photoSource(url: string): number | string {
  const key = demoKey(url);
  return key === null ? url : DEMO_IMAGES[key] ?? url;
}

export const isDemoImage = (url: string) => demoKey(url) !== null;
