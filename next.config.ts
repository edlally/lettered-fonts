import type { NextConfig } from 'next';

// `npm run build:static` sets LETTERED_STATIC=1: a static export in out/ with relative asset URLs (root page
// only), used for previews. It has no server, so the *.api.ts route handlers (checkout, webhook) are left out.
// `npm run build` is the normal server build (Vercel or any Node host) with checkout enabled.
const staticExport = process.env.LETTERED_STATIC === '1';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // no Next.js badge over the page in development (it sat bottom left, over the price on phones)
  devIndicators: false,
  pageExtensions: staticExport ? ['tsx', 'ts'] : ['tsx', 'ts', 'api.ts'],
  ...(staticExport ? { output: 'export' as const, assetPrefix: './' } : {}),
};

export default nextConfig;
