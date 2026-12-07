import type Stripe from 'stripe';
import type { AnyRing } from '../rings/types';
import { SITE } from '../site';

export interface PricedItem {
  ring: AnyRing;
  design: Record<string, unknown>;
  volumeMm3: number;
  /** Minor units, computed on the server. */
  unitAmount: number;
}

/** Stripe metadata values are capped at 500 characters: a longer value is split over `key`, `key_1`, `key_2`, …
    (lib/orders.ts joins them back). */
export const META_CHUNK = 490;
export function putChunked(meta: Record<string, string>, key: string, value: string): void {
  for (let i = 0, n = 0; i < value.length || n === 0; i += META_CHUNK, n++) meta[n ? `${key}_${n}` : key] = value.slice(i, i + META_CHUNK);
}

/** Stripe Checkout session parameters for a validated, server-priced bag.
    Each line item and the session metadata carry the full design (ring id + version + parameters), so every
    order can be regenerated exactly — the design opens in the configurator from a ?d= link (lib/share.ts). */
export function buildCheckoutSession(items: PricedItem[], origin: string): Stripe.Checkout.SessionCreateParams {
  const metadata: Record<string, string> = { items: String(items.length) };
  items.forEach((it, i) => {
    putChunked(metadata, `item_${i}`, JSON.stringify({ ring: `${it.ring.id}@${it.ring.version}`, design: it.design, volumeMm3: Math.round(it.volumeMm3) }));
  });
  if (Object.keys(metadata).length > 50) throw new Error('Too much design data for one Stripe checkout');
  return {
    mode: 'payment',
    line_items: items.map((it) => {
      const { title, details } = it.ring.describe(it.design);
      const sz = it.ring.size, size = sz?.options.find((o) => o.value === it.design[sz.key]);
      return {
        quantity: 1,
        price_data: {
          currency: SITE.currency,
          unit_amount: it.unitAmount,
          product_data: {
            name: title,
            description: [...(size ? [`Size ${size.label} (${size.also})`] : []), ...details].join(' · '),
            metadata: (() => { const m: Record<string, string> = { ring: `${it.ring.id}@${it.ring.version}` }; putChunked(m, 'design', JSON.stringify(it.design)); return m; })(),
          },
        },
      };
    }),
    metadata,
    shipping_address_collection: { allowed_countries: [...SITE.shipsTo] },
    success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/?checkout=cancelled`,
  };
}

/** Upper bound on items per checkout (with each design in at most two metadata chunks, inside Stripe's 50 keys). */
export const MAX_ITEMS = 20;
