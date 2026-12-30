export const RING_SIDES = ['face', 'ccw', 'cw'] as const;
export type RingSide = (typeof RING_SIDES)[number];

const IMAGE_EXT = '.jpg';

/** Sides without a real photo yet; these show the "unavailable" tile instead. */
const UNAVAILABLE_SIDES: Partial<Record<string, readonly RingSide[]>> = {
  V: ['ccw', 'cw'],
};

export function ringImageUrl(letter: string, side: RingSide = 'face'): string | null {
  const normalized = letter.toUpperCase();
  if (!/^[A-Z]$/.test(normalized)) return null;
  if (UNAVAILABLE_SIDES[normalized]?.includes(side)) return null;
  return `${import.meta.env.BASE_URL}lettersFinal/${normalized}/${side}${IMAGE_EXT}`;
}

/** Small crop of a ring's front photo, for the letters used on the cover. */
export function heroRingUrl(letter: string): string {
  return `${import.meta.env.BASE_URL}heroRings/${letter.toUpperCase()}${IMAGE_EXT}`;
}

export function ringSideAtIndex(index: number): RingSide {
  const i = ((index % 3) + 3) % 3;
  return RING_SIDES[i]!;
}
