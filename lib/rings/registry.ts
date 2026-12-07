import { lettered } from './lettered';
import type { AnyRing } from './types';

/** Every ring type the site sells. Add new ones here (and their panel in components/configurator/panels.ts). */
export const RINGS = { lettered } satisfies Record<string, AnyRing>;
export type RingId = keyof typeof RINGS;

/** The ring shown on the home page. */
export const FEATURED_RING: RingId = 'lettered';

export const ringIds = Object.keys(RINGS) as RingId[];
export const getRing = (id: string): AnyRing | undefined =>
  Object.prototype.hasOwnProperty.call(RINGS, id) ? RINGS[id as RingId] : undefined;

/** The product subset of a full parameter record (product + view), validated. */
export function designOf(ring: AnyRing, params: Record<string, unknown>) {
  const pick = Object.fromEntries(ring.designKeys.map((k) => [k, params[k]]));
  return ring.schema.safeParse(pick);
}
