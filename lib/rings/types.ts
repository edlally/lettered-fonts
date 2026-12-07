import type { z } from 'zod';

/**
 * One procedural ring type. Everything here is plain data + pure functions, so it runs in the browser
 * (configurator, bag) and on the server (checkout re-validates and re-prices every design).
 * Add a ring type: write its engine in engines/<id>/, a definition like lib/rings/lettered.ts, a panel in
 * components/rings/<id>/, then register it in lib/rings/registry.ts and components/configurator/panels.ts.
 */
export interface RingDefinition<D extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  /** Bump together with the engine's ENGINE.version whenever geometry changes; old bag items are then refused. */
  version: number;
  name: string;
  tagline: string;
  /** File in public/engines/ (built from engines/<id>/). */
  engine: string;
  /** Product parameters (what the customer buys). */
  defaults: D;
  /** Viewing parameters (studio, camera, overlays); never part of an order. */
  viewDefaults: Record<string, unknown>;
  /** Strict validation of product parameters. */
  schema: z.ZodType<D>;
  designKeys: readonly (keyof D & string)[];
  describe(design: D): { title: string; details: string[] };
  /** Plausible material volume range (mm³) for this design; the server rejects estimates outside it. */
  volumeBounds(design: D): [number, number];
  /** Price in minor units (pence), from the design and its material volume. */
  price(design: D, volumeMm3: number): number;
  grams(design: D, volumeMm3: number): number;
  /** Optional: turns a design saved by an older version (links, bags) into this version's, or null if it cannot. */
  migrate?(design: Record<string, unknown>, fromVersion: number): Record<string, unknown> | null;
  /** Optional: the ring size, picked in the panel or the bag. A null value means "not chosen yet"; checkout asks for it. */
  size?: {
    key: keyof D & string;
    /** the size the engine draws while none is chosen */
    preview: number;
    /** label: the size itself; diameter: the inside diameter, e.g. "17.2 mm"; also: other scales, e.g. "EU 54 · US 6¾" */
    options: { value: number; label: string; diameter: string; also: string }[];
    /** Factor for the material volume when the size changes from the design's current one to `to`. */
    volumeScale(design: D, to: number): number;
  };
  /** Optional: a text parameter the customer can type straight onto the ring in 3D (and how to clean what they type). */
  editableText?: { key: keyof D & string; clean(value: string): string };
  /** Optional: option ids the site offers that the engine does not know (logged in development). */
  checkCatalog?(catalog: { fonts: { id: string }[]; metals: string[]; finishes: string[] }): string[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyRing = RingDefinition<any>;
