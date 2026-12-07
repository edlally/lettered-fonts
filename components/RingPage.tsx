import { Configurator } from '@/components/configurator/Configurator';
import { SiteHeader } from '@/components/site/SiteHeader';
import type { RingId } from '@/lib/rings/registry';

/** A ring type's page: the studio (ring, options, bag) with the site header on top. */
export function RingPage({ ringId }: { ringId: RingId }) {
  return (
    <main className="ring-page">
      <Configurator ringId={ringId} />
      <SiteHeader />
    </main>
  );
}
