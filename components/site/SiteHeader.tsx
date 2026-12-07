'use client';

import { useBag } from '@/components/bag/BagProvider';
import { ASSET_BASE } from '@/lib/site';
import { BagIcon } from './Icons';
import { Logo } from './Logo';

/** Top-right cluster: bag and the logo. */
export function SiteHeader() {
  const bag = useBag();
  const n = bag.items.length;
  return (
    <header className="topbar">
      <button type="button" className="icon-btn bag-btn" onClick={bag.open} aria-label={`Bag, ${n} item${n === 1 ? '' : 's'}`}>
        <BagIcon />
        {n > 0 && <span className="count">{n}</span>}
      </button>
      <a className="logo-slot" href={ASSET_BASE} aria-label="softlabs, home">
        <Logo />
      </a>
    </header>
  );
}
