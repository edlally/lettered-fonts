import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RingPage } from '@/components/RingPage';
import { getRing, ringIds, type RingId } from '@/lib/rings/registry';
import { SITE } from '@/lib/site';

export const dynamicParams = false;
export function generateStaticParams() {
  return ringIds.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const ring = getRing((await params).slug);
  return ring ? { title: { absolute: SITE.name } } : {};   // just the brand in the tab, like the home page (owner, 2026-12-05)
}

export default async function RingTypePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!getRing(slug)) notFound();
  return <RingPage ringId={slug as RingId} />;
}
