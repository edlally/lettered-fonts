import type { Metadata } from 'next';
import { SiteHeader } from '@/components/site/SiteHeader';
import { ASSET_BASE } from '@/lib/site';
import { ClearBag } from './ClearBag';

export const metadata: Metadata = { title: 'Thank you', robots: { index: false } };

export default function CheckoutSuccess() {
  return (
    <main className="plain-page">
      <SiteHeader />
      <div className="plain-card">
        <h1>Thank you</h1>
        <p>Your order is in. We’ll be in touch by email as your ring is cast and hand-finished.</p>
        <a className="btn primary" href={ASSET_BASE}>Back to the studio</a>
      </div>
      <ClearBag />
    </main>
  );
}
