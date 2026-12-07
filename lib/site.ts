/** Site-wide settings. */
export const SITE = {
  /** The brand (owner, 2026-12-05). The ring pages' browser tab reads just this; other pages read "Page · softlabs". */
  name: 'softlabs',
  currency: 'gbp' as const,
  locale: 'en-GB',
  /** Countries Stripe Checkout accepts delivery addresses for (ISO 3166-1 alpha-2). */
  shipsTo: ['GB'] as const,
};

/** What Checkout in the bag does. 'stl' (this prebuild, owner 2026-12-04): builds and downloads each ring's watertight
    STL at its chosen size, no payment. 'stripe': the real checkout (needs STRIPE_SECRET_KEY and a server build). */
export const CHECKOUT_MODE: 'stl' | 'stripe' = 'stl';

/** 'static' for the static preview build (no server: checkout is switched off). */
export const DEPLOY_TARGET = process.env.NEXT_PUBLIC_DEPLOY_TARGET === 'static' ? 'static' : 'server';

/** Prefix for files in public/. '/' normally; './' in the static preview so it works from any folder (root page only). */
export const ASSET_BASE = process.env.NEXT_PUBLIC_ASSET_BASE || '/';
export const asset = (path: string) => ASSET_BASE + path.replace(/^\/+/, '');
