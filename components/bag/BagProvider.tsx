'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getRing } from '@/lib/rings/registry';

export interface BagItem {
  id: string;
  ringId: string;
  ringVersion: number;
  design: Record<string, unknown>;
  volumeMm3: number;
  /** Minor units (pence). Display only — the server re-prices every item at checkout. */
  price: number;
  title: string;
  details: string[];
  thumb: string | null;
  addedAt: number;
}

interface Bag {
  items: BagItem[];
  /** True once the saved bag has been read from this browser. */
  ready: boolean;
  isOpen: boolean;
  open: () => void;
  close: () => void;
  add: (item: Omit<BagItem, 'id' | 'addedAt'>) => void;
  remove: (id: string) => void;
  /** Pick a ring's size: the design, the material estimate and the price follow. */
  setSize: (id: string, value: number) => void;
  clear: () => void;
}

const KEY = 'ring-studio.bag.v1';
const BagContext = createContext<Bag | null>(null);

/** A design with a new size: material volume scaled, price and description redone. */
function resized(item: BagItem, value: number): BagItem {
  const ring = getRing(item.ringId), sz = ring?.size;
  if (!ring || !sz) return item;
  const parsed = ring.schema.safeParse(item.design);
  if (!parsed.success) return item;
  const volumeMm3 = item.volumeMm3 * sz.volumeScale(parsed.data, value);
  const design = { ...parsed.data, [sz.key]: value };
  return { ...item, design, volumeMm3, price: ring.price(design, volumeMm3), ...ring.describe(design) };
}

/** Bag items saved by an older version of a ring are brought up to date where the ring knows how (or dropped). */
function upgrade(item: BagItem): BagItem | null {
  const ring = getRing(item.ringId);
  if (!ring) return null;
  if (item.ringVersion === ring.version) return item;
  const design = ring.migrate?.(item.design, item.ringVersion);
  const parsed = design ? ring.schema.safeParse(design) : null;
  if (!parsed?.success) return null;
  const d = parsed.data as Record<string, unknown>, old = item.design as Record<string, unknown>;
  // deeper letters than before (older minimum): about that much more metal
  const depth = typeof old.thick === 'number' && typeof d.thick === 'number' && old.thick > 0 ? d.thick / old.thick : 1;
  const volumeMm3 = item.volumeMm3 * depth;
  return { ...item, ringVersion: ring.version, design: d, volumeMm3, price: ring.price(d, volumeMm3), ...ring.describe(d) };
}

function load(): BagItem[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.map(upgrade).filter((x): x is BagItem => !!x) : [];
  } catch {
    return [];
  }
}

export function BagProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<BagItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [isOpen, setOpen] = useState(false);

  useEffect(() => {
    setItems(load());
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {
      /* storage full or unavailable: the bag still works for this visit */
    }
  }, [items, loaded]);

  const add = useCallback((item: Omit<BagItem, 'id' | 'addedAt'>) => {
    const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now() + Math.random());
    setItems((list) => [...list, { ...item, id, addedAt: Date.now() }]);
  }, []);
  const remove = useCallback((id: string) => setItems((list) => list.filter((x) => x.id !== id)), []);
  const setSize = useCallback((id: string, value: number) => setItems((list) => list.map((x) => (x.id === id ? resized(x, value) : x))), []);
  const clear = useCallback(() => setItems([]), []);
  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);

  const value = useMemo(() => ({ items, ready: loaded, isOpen, open, close, add, remove, setSize, clear }), [items, loaded, isOpen, open, close, add, remove, setSize, clear]);
  return <BagContext.Provider value={value}>{children}</BagContext.Provider>;
}

export function useBag(): Bag {
  const ctx = useContext(BagContext);
  if (!ctx) throw new Error('useBag must be used inside <BagProvider>');
  return ctx;
}
