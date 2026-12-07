'use client';

import { useEffect, useRef, useState } from 'react';
import { formatPrice } from '@/lib/money';
import { getRing } from '@/lib/rings/registry';
import { CHECKOUT_MODE, DEPLOY_TARGET } from '@/lib/site';
import { getStlExporter } from '@/lib/stlExport';
import { CloseIcon } from '@/components/site/Icons';
import { useBag } from './BagProvider';

export function BagDrawer() {
  const bag = useBag();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [making, setMaking] = useState<{ n: number; of: number; p: number } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const total = bag.items.reduce((s, x) => s + x.price, 0);
  const sizeOf = (item: (typeof bag.items)[number]) => {
    const sz = getRing(item.ringId)?.size;
    return sz ? { ...sz, value: item.design[sz.key] as number | null } : null;
  };
  const unsized = bag.items.filter((x) => { const s = sizeOf(x); return s && s.value == null; }).length;

  useEffect(() => {
    if (!bag.isOpen) return;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && bag.close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bag.isOpen, bag.close]);

  useEffect(() => {
    if (!bag.isOpen) setNote(null);
  }, [bag.isOpen]);

  async function checkout() {
    if (unsized) {
      setNote(unsized === 1 && bag.items.length === 1 ? 'Choose your ring size first.' : 'Choose a size for each ring first.');
      return;
    }
    if (CHECKOUT_MODE === 'stl') {
      await downloadFiles();
      return;
    }
    if (DEPLOY_TARGET === 'static') {
      setNote('Checkout is switched off in this preview. It runs on the live site once payments are connected.');
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items: bag.items.map(({ ringId, ringVersion, design, volumeMm3 }) => ({ ringId, ringVersion, design, volumeMm3 })) }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.url) {
        window.location.assign(data.url);
        return;
      }
      setNote(data.message || 'Checkout is unavailable right now. Please try again in a moment.');
    } catch {
      setNote('Checkout could not be reached. Check your connection and try again.');
    }
    setBusy(false);
  }

  /* prebuild: no payment yet; Checkout downloads each ring as an STL at its chosen size (lib/stlExport.ts) */
  async function downloadFiles() {
    const make = getStlExporter();
    if (!make) {
      setNote('Open the ring studio to download the 3D files.');
      return;
    }
    setBusy(true);
    setNote(null);
    const files: string[] = [];
    const items = bag.items;
    for (let n = 0; n < items.length; n++) {
      setMaking({ n, of: items.length, p: 0 });
      const r = await make(items[n].ringId, items[n].design, (p) => setMaking({ n, of: items.length, p }));
      if (!r.ok) {
        setNote(r.message);
        break;
      }
      files.push(r.file);
    }
    setMaking(null);
    setBusy(false);
    if (files.length) setNote(files.length === 1 ? `Downloaded ${files[0]}` : `Downloaded ${files.length} STL files`);
  }
  const busyLabel = making
    ? `Building ${making.of > 1 ? `ring ${making.n + 1} of ${making.of}` : 'the 3D file'}… ${Math.round(making.p * 100)}%`
    : 'Opening checkout…';

  return (
    <>
      <div className={`bag-scrim${bag.isOpen ? ' is-open' : ''}`} onClick={bag.close} aria-hidden />
      <aside className={`bag${bag.isOpen ? ' is-open' : ''}`} role="dialog" aria-modal="true" aria-label="Your bag" aria-hidden={!bag.isOpen} inert={!bag.isOpen}>
        <div className="bag-head">
          <h2>Your bag</h2>
          <button ref={closeRef} type="button" className="icon-btn plain" onClick={bag.close} aria-label="Close bag"><CloseIcon /></button>
        </div>
        <div className="bag-list">
          {bag.items.length === 0 && <p className="bag-empty">Your bag is empty.</p>}
          {bag.items.map((item) => {
            const size = sizeOf(item), chosen = size?.options.find((o) => o.value === size.value);
            return (
              <article className="bag-item" key={item.id}>
                {item.thumb ? <img src={item.thumb} alt="" /> : <span className="bag-thumb" />}
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.details.join(' · ')}</p>
                  {size && (
                    <label className={`bag-size${chosen ? '' : ' is-needed'}`}>
                      <span>Size</span>
                      <select
                        value={chosen ? String(chosen.value) : ''}
                        onChange={(e) => { bag.setSize(item.id, Number(e.target.value)); setNote(null); }}
                        aria-label={`Ring size for ${item.title}`}
                      >
                        {!chosen && <option value="" disabled>Choose</option>}
                        {size.options.map((o) => <option key={o.value} value={String(o.value)}>{`${o.label}  ·  ${o.diameter}`}</option>)}
                      </select>
                      {chosen && <small>{chosen.also}</small>}
                    </label>
                  )}
                  <button type="button" className="link" onClick={() => bag.remove(item.id)}>Remove</button>
                </div>
                <span className="amt">{formatPrice(item.price)}</span>
              </article>
            );
          })}
        </div>
        {bag.items.length > 0 && (
          <div className="bag-foot">
            <div className="bag-total"><span>Subtotal</span><b>{formatPrice(total)}</b></div>
            <button type="button" className="btn primary block" onClick={checkout} disabled={busy}>{busy ? busyLabel : 'Checkout'}</button>
            {note ? <p className="bag-note" role="status">{note}</p> : <p className="fine">{unsized ? 'UK sizes, with the inside diameter. Not sure of yours? Measure a ring that fits across the inside.' : 'Each ring is cast and hand-finished to order.'}</p>}
          </div>
        )}
      </aside>
    </>
  );
}
