import { getRing } from './rings/registry';

/** Designs travel in links as ?d=<base64url JSON>. Decoding re-validates against the ring's schema. */
export function encodeDesign(ringId: string, version: number, design: Record<string, unknown>): string {
  const json = JSON.stringify({ r: ringId, v: version, d: design });
  return btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeDesign(token: string): { ringId: string; design: Record<string, unknown> } | null {
  try {
    const json = atob(token.replace(/-/g, '+').replace(/_/g, '/'));
    const { r, v, d } = JSON.parse(json);
    const ring = getRing(String(r));
    if (!ring) return null;
    const design = v === ring.version ? d : ring.migrate?.(d, v);
    if (!design) return null;
    const parsed = ring.schema.safeParse(design);
    return parsed.success ? { ringId: ring.id, design: parsed.data } : null;
  } catch {
    return null;
  }
}
