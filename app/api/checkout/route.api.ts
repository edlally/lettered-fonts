// Server builds only (the static preview leaves out *.api.ts routes; see next.config.ts).
import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { z } from 'zod';
import { buildCheckoutSession, MAX_ITEMS, type PricedItem } from '@/lib/checkout/session';
import { getRing } from '@/lib/rings/registry';

export const runtime = 'nodejs';

const Body = z.object({
  items: z
    .array(z.object({
      ringId: z.string().max(40),
      ringVersion: z.number().int(),
      design: z.record(z.string(), z.unknown()),
      volumeMm3: z.number().positive().finite(),
    }))
    .min(1)
    .max(MAX_ITEMS),
});

const fail = (status: number, error: string, message: string) => NextResponse.json({ error, message }, { status });

/** Re-validates and re-prices every design on the server, then opens a Stripe Checkout session. */
export async function POST(req: Request) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return fail(503, 'checkout_not_configured', 'Payments are not connected yet.');

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return fail(400, 'bad_request', 'That bag could not be read.');
  }

  const priced: PricedItem[] = [];
  for (const item of body.items) {
    const ring = getRing(item.ringId);
    if (!ring) return fail(400, 'unknown_ring', 'One of these rings is no longer available.');
    if (item.ringVersion !== ring.version) {
      return fail(409, 'stale_design', 'One of these designs was made with an earlier version of the studio. Please remove it and add it again.');
    }
    const parsed = ring.schema.safeParse(item.design);
    if (!parsed.success) return fail(400, 'invalid_design', 'One of these designs is not valid.');
    if (ring.size && parsed.data[ring.size.key] == null) return fail(400, 'needs_size', 'Choose a size for each ring first.');
    const [lo, hi] = ring.volumeBounds(parsed.data);
    if (item.volumeMm3 < lo || item.volumeMm3 > hi) return fail(400, 'implausible_volume', 'One of these designs could not be priced.');
    priced.push({ ring, design: parsed.data, volumeMm3: item.volumeMm3, unitAmount: ring.price(parsed.data, item.volumeMm3) });
  }

  const origin = process.env.SITE_URL?.replace(/\/+$/, '') || new URL(req.url).origin;
  try {
    const session = await new Stripe(key).checkout.sessions.create(buildCheckoutSession(priced, origin));
    if (!session.url) throw new Error('Stripe returned no checkout URL');
    return NextResponse.json({ url: session.url });
  } catch (e) {
    console.error('[checkout]', e);
    return fail(502, 'stripe_error', 'Checkout is unavailable right now. Please try again in a moment.');
  }
}
