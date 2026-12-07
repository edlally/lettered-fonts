// Server builds only. Point a Stripe webhook (event: checkout.session.completed) at /api/stripe/webhook.
import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { recordOrder } from '@/lib/orders';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const key = process.env.STRIPE_SECRET_KEY;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!key || !secret) return NextResponse.json({ error: 'webhook_not_configured' }, { status: 503 });
  const signature = req.headers.get('stripe-signature');
  if (!signature) return NextResponse.json({ error: 'missing_signature' }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = new Stripe(key).webhooks.constructEvent(await req.text(), signature, secret);
  } catch {
    return NextResponse.json({ error: 'bad_signature' }, { status: 400 });
  }
  if (event.type === 'checkout.session.completed') await recordOrder(event.data.object);
  return NextResponse.json({ received: true });
}
