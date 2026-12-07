'use client';

import { useEffect } from 'react';
import { useBag } from '@/components/bag/BagProvider';

/** The order is paid: empty the bag. */
export function ClearBag() {
  const { ready, clear, close } = useBag();
  useEffect(() => {
    if (!ready) return;
    clear();
    close();
  }, [ready, clear, close]);
  return null;
}
