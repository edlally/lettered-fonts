import { asset } from '@/lib/site';

/** The softlabs logo (owner, 2026-12-04). The letters are an alpha mask cut from the owner's artwork
    (public/brand/softlabs-wordmark.png) and take their colour from CSS (.logo-mark in app/globals.css): a brightened
    grey gradient on the dark Onyx scene and its opposite, a near-black gradient, on the light scenes (Studio, Blush). */
export function Logo() {
  const url = `url(${asset('/brand/softlabs-wordmark.png')})`;
  return <span className="logo-mark" role="img" aria-label="softlabs" style={{ WebkitMaskImage: url, maskImage: url }} />;
}
