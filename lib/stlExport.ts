/** Prebuild checkout (owner, 2026-12-04): Checkout in the bag downloads each ring as a watertight STL instead of
    taking payment. The bag lives outside the studio, so the studio on the page registers how to build a design's
    file here and the bag asks it. Switch back to Stripe with CHECKOUT_MODE in lib/site.ts. */
export type StlResult = { ok: true; file: string; grams: number } | { ok: false; message: string };
export type StlExporter = (ringId: string, design: Record<string, unknown>, onProgress?: (p: number) => void) => Promise<StlResult>;

let exporter: StlExporter | null = null;

/** Returns the unregister function (for a React effect's cleanup). */
export function registerStlExporter(fn: StlExporter): () => void {
  exporter = fn;
  return () => {
    if (exporter === fn) exporter = null;
  };
}

export const getStlExporter = () => exporter;
