import type { Metadata } from 'next';
import { RingPage } from '@/components/RingPage';
import { FEATURED_RING } from '@/lib/rings/registry';
import { SITE } from '@/lib/site';

/* the browser tab reads just the brand (owner, 2026-12-05: it read "Lettered — …") */
export const metadata: Metadata = { title: { absolute: SITE.name } };

export default function Home() {
  return <RingPage ringId={FEATURED_RING} />;
}
