'use client';

import { useEffect, useRef, type RefObject } from 'react';
import type { EngineListener, Insets, RingEngineApi } from './types';

const loads = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
  let p = loads.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        loads.delete(src);
        reject(new Error('The 3D preview could not be loaded. Check your connection and reload the page.'));
      };
      document.head.appendChild(s);
    });
    loads.set(src, p);
  }
  return p;
}

/**
 * Loads a ring engine script once per page and mounts it on the canvas. Returns a ref to the engine api
 * (null until mounted). initial/insets are read once, at mount time.
 */
export function useRingEngine(o: {
  ringId: string;
  src: string;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  overlayRef?: RefObject<HTMLCanvasElement | null>;
  initial: () => Record<string, unknown>;
  insets: () => Insets;
  onEvent: EngineListener;
}): RefObject<RingEngineApi | null> {
  const apiRef = useRef<RingEngineApi | null>(null);
  const latest = useRef(o);
  useEffect(() => {
    latest.current = o;
  });

  useEffect(() => {
    let cancelled = false;
    const emit = (type: string, data: unknown) => (latest.current.onEvent as (t: string, d: unknown) => void)(type, data);
    loadScript(o.src)
      .then(() => {
        const canvas = latest.current.canvasRef.current;
        if (cancelled || !canvas) return;
        const factory = window.RingEngines?.[o.ringId];
        if (!factory) throw new Error(`The "${o.ringId}" ring engine did not load.`);
        apiRef.current = factory.mount({ canvas, overlay: latest.current.overlayRef?.current ?? null, initial: latest.current.initial(), insets: latest.current.insets(), on: emit });
      })
      .catch((e: Error) => emit('error', { message: e.message }));
    return () => {
      cancelled = true;
      apiRef.current?.dispose();
      apiRef.current = null;
    };
  }, [o.ringId, o.src]);

  return apiRef;
}
