import { SITE } from './site';

/** Format an amount in minor units (pence) for display. Whole pounds show without decimals. */
export function formatPrice(minor: number): string {
  return new Intl.NumberFormat(SITE.locale, {
    style: 'currency',
    currency: SITE.currency.toUpperCase(),
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}
