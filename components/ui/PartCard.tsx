'use client';

import type { CSSProperties, ReactNode } from 'react';
import { CloseIcon } from '@/components/site/Icons';

/** Frame for the card that appears beside a part of the ring the customer clicked. */
export function PartCardFrame({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <>
      <header className="part-card-head">
        <h3>{title}</h3>
        <button type="button" className="icon-btn plain sm" onClick={onClose} aria-label="Close"><CloseIcon /></button>
      </header>
      <div className="part-card-body">{children}</div>
    </>
  );
}

export type PartCardStyle = CSSProperties;
