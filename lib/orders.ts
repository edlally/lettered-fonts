import type Stripe from 'stripe';

/**
 * Called once for each paid checkout, from the Stripe webhook. For now it only writes a log line (no customer
 * details), so orders live in the Stripe dashboard. This is the place to add: saving the order to a database,
 * generating and storing the STL, and emailing the workshop and the customer.
 */
export async function recordOrder(session: Stripe.Checkout.Session): Promise<void> {
  const n = Number(session.metadata?.items ?? 0);
  const items = Array.from({ length: n }, (_, i) => {
    try {
      // long designs are split over item_i, item_i_1, … (lib/checkout/session.ts)
      let s = session.metadata?.[`item_${i}`] ?? 'null';
      for (let n = 1; session.metadata?.[`item_${i}_${n}`] != null; n++) s += session.metadata[`item_${i}_${n}`];
      return JSON.parse(s);
    } catch {
      return null;
    }
  });
  console.info('[order] paid', JSON.stringify({ session: session.id, amount: session.amount_total, currency: session.currency, items }));
}
