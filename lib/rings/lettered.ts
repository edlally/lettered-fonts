import { z } from 'zod';
import type { RingDefinition } from './types';

/* Option catalogues. The ids must match the engine's (engines/lettered/engine.js: FONTS, METALS, FINISH);
   checkCatalog below reports drift in the browser console. */
/* lower: the style draws the word in lower case. The text itself stays in capitals (schema, links, bags, checkout), so
   switching style never changes the word. Italic is Helvetica Black Italic (owner, 2026-12-05). */
export const FONTS = [
  { id: 'archivo', label: 'Block', lower: false },
  { id: 'helvetica', label: 'Italic', lower: true },
] as const;
/** The word as the ring shows it (lower case in a lower-case style). */
export const shownText = (text: string, font: string) => (FONTS.find((f) => f.id === font)?.lower ? text.toLowerCase() : text);

/* Metals are picked in two steps: the colour (a swatch), then the grade (carat, or the kind of silver). Each metal id is
   one colour + grade; densities are typical published values (g/cm³) for casting alloys of that grade. */
/* silver shows first in the colour swatches (owner, 2026-12-04); the page still opens on 18ct yellow gold (`defaults.metal`) */
export const METAL_FAMILIES = [
  { id: 'silver', label: 'Silver', swatch: 'linear-gradient(135deg,#ffffff,#d6d6d6 55%,#8e8e8e)' },
  { id: 'yellow', label: 'Yellow gold', swatch: 'linear-gradient(135deg,#ffe9a8,#d9a63a 55%,#8f661b)' },
  { id: 'white', label: 'White gold', swatch: 'linear-gradient(135deg,#ffffff,#cfcac1 55%,#8d8981)' },
  { id: 'rose', label: 'Rose gold', swatch: 'linear-gradient(135deg,#ffd9c9,#d89480 55%,#8f5444)' },
  { id: 'platinum', label: 'Platinum', swatch: 'linear-gradient(135deg,#f2f0ee,#aaa8a4 55%,#6b6965)' },
] as const;
export type MetalFamily = (typeof METAL_FAMILIES)[number]['id'];
const metal = <I extends string>(id: I, family: MetalFamily, grade: string, label: string, swatch: string, density: number) =>
  ({ id, family, grade, label, swatch, density }) as const;
export const METALS = [
  metal('yellow9', 'yellow', '9ct', '9ct yellow gold', 'linear-gradient(135deg,#fbecc0,#d2ae62 55%,#8a6a2c)', 11.1),
  metal('yellow14', 'yellow', '14ct', '14ct yellow gold', 'linear-gradient(135deg,#feeab4,#d6aa4c 55%,#8c6824)', 13.0),
  metal('yellow18', 'yellow', '18ct', '18ct yellow gold', 'linear-gradient(135deg,#ffe9a8,#d9a63a 55%,#8f661b)', 15.5),
  metal('yellow22', 'yellow', '22ct', '22ct yellow gold', 'linear-gradient(135deg,#ffe49a,#dc9c26 55%,#8f5e10)', 17.8),
  metal('white9', 'white', '9ct', '9ct white gold', 'linear-gradient(135deg,#fbfaf6,#c9c3b6 55%,#88837a)', 11.9),
  metal('white18', 'white', '18ct', '18ct white gold', 'linear-gradient(135deg,#ffffff,#cfcac1 55%,#8d8981)', 15.6),
  metal('rose9', 'rose', '9ct', '9ct rose gold', 'linear-gradient(135deg,#ffdccd,#d99c88 55%,#8f5a48)', 11.1),
  metal('rose18', 'rose', '18ct', '18ct rose gold', 'linear-gradient(135deg,#ffd9c9,#d89480 55%,#8f5444)', 15.1),
  metal('platinum', 'platinum', '950', 'Platinum', 'linear-gradient(135deg,#f2f0ee,#aaa8a4 55%,#6b6965)', 20.7),
  metal('silver', 'silver', 'Sterling', 'Sterling silver', 'linear-gradient(135deg,#ffffff,#d6d6d6 55%,#8e8e8e)', 10.4),
  metal('silver-tr', 'silver', 'Tarnish-resistant', 'Tarnish-resistant silver', 'linear-gradient(135deg,#ffffff,#dadad8 55%,#909090)', 10.3),
] as const;
export type MetalId = (typeof METALS)[number]['id'];
/** The grade picked when the customer switches colour: the same carat if that colour has it, else 18ct / sterling. */
export const FAMILY_DEFAULT: Record<MetalFamily, MetalId> = { yellow: 'yellow18', white: 'white18', rose: 'rose18', platinum: 'platinum', silver: 'silver' };
/** Metal ids from before the carats (designs saved by version 2). Black steel is no longer made: those designs are refused. */
const OLD_METAL: Record<string, MetalId | null> = { yellow: 'yellow18', rose: 'rose18', white: 'white18', platinum: 'platinum', silver: 'silver', black: null };

export const FINISHES = [
  { id: 'polished', label: 'Polished' },
  { id: 'satin', label: 'Satin' },
  { id: 'matte', label: 'Matte' },
] as const;

export const GAPS = [
  { id: 'low', label: 'Low' },
  { id: 'mid', label: 'Mid' },
  { id: 'close', label: 'Touch' },
] as const;

export const TEXT_MAX = 24;
export const cleanText = (v: string) => v.toUpperCase().replace(/[^A-Z0-9 &+\-#/@$]/g, '').slice(0, TEXT_MAX);

/* ── Ring sizes ── UK (BS 6820) letters are the main scale: A = 0, B = 1, … in half sizes; the inside circumference is
   37.5 mm + 1.25 mm a size (the engine uses the same formula). EU sizes are the circumference in mm; US sizes are shown
   alongside, to the nearest quarter. The preview is drawn at UK N until the customer picks a size (Design tab or bag). */
export const PREVIEW_UK = 13;
export const ukCircumference = (uk: number) => 37.5 + 1.25 * uk;
export const ringDiameter = (uk: number) => ukCircumference(uk) / Math.PI;
export const ukLabel = (uk: number) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(uk)] + (uk % 1 >= 0.5 ? '½' : '');
export const euSize = (uk: number) => Math.round(ukCircumference(uk));
export const usSize = (uk: number) => Math.max(0, Math.round(((ringDiameter(uk) - 11.63) / 0.8128) * 4) / 4);
const quarters = (v: number) => {
  const w = Math.floor(v), f = v - w;
  return (w || f === 0 ? String(w) : '') + (f === 0.25 ? '¼' : f === 0.5 ? '½' : f === 0.75 ? '¾' : '');
};
export const usLabel = (uk: number) => quarters(usSize(uk));
/** "EU 54 · US 6¾": shown quietly beside the UK size. */
export const sizeAlso = (uk: number) => `EU\u00a0${euSize(uk)} · US\u00a0${usLabel(uk)}`;
/** The sizes a customer can pick (F to Z, in half sizes). */
export const UK_SIZES: number[] = Array.from({ length: 41 }, (_, i) => 5 + i / 2);
/** The sizes as the customer sees them: UK letter, the inside diameter (for anyone who doesn't know their size) and
    the EU / US equivalents. */
export const SIZE_OPTIONS = UK_SIZES.map((uk) => ({ value: uk, label: ukLabel(uk), diameter: `${ringDiameter(uk).toFixed(1)}\u00a0mm`, also: sizeAlso(uk) }));
/** Older links and bags carried US sizes. */
export const usToUk = (us: number) => Math.round(((((11.63 + 0.8128 * us) * Math.PI) - 37.5) / 1.25) * 2) / 2;

export const RANGES = {
  uk: { min: 5, max: 25, step: 0.5 },
  width: { min: 4, max: 12, step: 0.5 },
  thick: { min: 1.4, max: 3.2, step: 0.1 },
  shank: { min: 15, max: 100, step: 5 },
} as const;

const ids = <T extends readonly { id: string }[]>(list: T) =>
  list.map((x) => x.id) as unknown as readonly [T[number]['id'], ...T[number]['id'][]];
const stepped = ({ min, max, step }: { min: number; max: number; step: number }) =>
  z.number().min(min).max(max).refine((v) => Math.abs((v - min) / step - Math.round((v - min) / step)) < 1e-6, 'Not a valid step');

/** A bar the customer adds. Between two pieces: k is the gap (0 = between the first two letters). Inside one letter
    (bridging two of its strokes where the space between is open, e.g. the arms of a V): l is the piece, x where across it
    (0 = left ink edge, 1 = right). y is the height in mm from the mid-plane. */
export const MAX_CONNECTORS = 8;
const connY = z.number().min(-8).max(8);
const connector = z.union([
  z.strictObject({ k: z.number().int().min(0).max(63), y: connY }),
  z.strictObject({ l: z.number().int().min(0).max(63), x: z.number().min(0).max(1), y: connY }),
]);

/** Automatic bars the customer removed, each as gap + the two pieces it joined ("3EV"; "~" is the back band), so an
    edited word never loses a bar at a joint the customer hasn't seen. */
export const MAX_REMOVED_BARS = 8;
const barKey = z.string().regex(/^\d{1,2}[A-Z0-9 &+\-#/@$~]{2}$/);
/** noBars after removing the automatic bar `key`. Entries that no longer match a bar on the ring are let go; null when the
    list is full. */
export function removeBar(noBars: readonly string[], key: string, bars?: readonly { key: string }[] | null): string[] | null {
  const live = bars ? noBars.filter((k) => bars.some((b) => b.key === k)) : [...noBars];
  if (live.includes(key)) return live;
  if (live.length >= MAX_REMOVED_BARS) return null;
  return [...live, key];
}
/** How a piece of the ring reads in a sentence: a letter, the space between words, or the back band. */
export const pieceName = (c: string | null | undefined) => (c === 'band' ? 'the band' : c && c.trim() ? c : 'the space');

export const letteredSchema = z.strictObject({
  text: z.string().max(TEXT_MAX).regex(/^[A-Z0-9 &+\-#/@$]*$/),
  repeat: z.boolean(),
  font: z.enum(ids(FONTS)).catch('archivo'), // styles that were removed (Tall, Round, Serif, Slab) open as Block
  gap: z.enum(ids(GAPS)),
  /** UK size; null until the customer picks one (Design tab or bag; checkout asks for it). */
  uk: stepped(RANGES.uk).nullable(),
  width: stepped(RANGES.width),
  thick: stepped(RANGES.thick),
  shank: stepped(RANGES.shank),
  /** the plain back band runs on into the letters at its ends until it meets them on every row (no gap left) */
  bandFit: z.boolean().default(false), // designs from before the option keep the band as it was
  metal: z.enum(ids(METALS)),
  finish: z.enum(ids(FINISHES)),
  bars: z.boolean(),
  bevel: z.boolean(),
  conns: z.array(connector).max(MAX_CONNECTORS),
  noBars: z.array(barKey).max(MAX_REMOVED_BARS).default([]), // designs from before bars could be removed have none
});
export type LetteredDesign = z.infer<typeof letteredSchema>;

export const LETTERED_DEFAULTS: LetteredDesign = {
  /* SOFT at 5 mm letter height (owner, 2026-12-04). bandFit on by default (owner, 2026-12-04); old links and bags keep theirs */
  text: 'SOFT', repeat: false, font: 'archivo', gap: 'low', uk: null, width: 5, thick: 1.8, shank: 45, bandFit: true,
  metal: 'yellow18', finish: 'polished', bars: true, bevel: true, conns: [], noBars: [],
};

/** Version 1 designs: US sizes, letter depth from 1.2 mm, apostrophes, no connectors. Version 2: metals without carats
    (and bars at least 1.3 mm, which the engine now draws at 1 mm). */
function migrate(d: Record<string, unknown>, from: number): Record<string, unknown> | null {
  if (!d || typeof d !== 'object' || from < 1 || from > 2) return null;
  let rest = d;
  if (from === 1) {
    const { us, ...r } = d as Record<string, unknown> & { us?: unknown };
    const text = typeof r.text === 'string' ? r.text : '';
    if (cleanText(text) !== text) return null; // an apostrophe: the letters (and the price) would change
    const thick = typeof r.thick === 'number' ? Math.max(RANGES.thick.min, r.thick) : r.thick;
    const uk = typeof us === 'number' ? Math.min(RANGES.uk.max, Math.max(RANGES.uk.min, usToUk(us))) : null;
    rest = { ...r, thick, uk, conns: [], noBars: [], bandFit: false };
  }
  const m = typeof rest.metal === 'string' ? OLD_METAL[rest.metal] : undefined;
  return m ? { ...rest, metal: m } : null;
}

/* ──────────────────────────────────────────────────────────────────────────────────────────────
   PLACEHOLDER PRICING — every number below is a stand-in. Set real prices before taking orders.
   price = base + metal weight × rate per gram × allowance, rounded up to the next £5 (VAT inclusive).
   ────────────────────────────────────────────────────────────────────────────────────────────── */
export const PRICING = {
  baseGBP: 145, // casting, hand finishing, packaging
  metalAllowance: 1.12, // extra metal for sprues and finishing loss
  /* GUESSES (Dec 2026): about the fine-metal content at ~£100/g gold, with a little more for the white golds */
  ratePerGramGBP: {
    yellow9: 39, yellow14: 60, yellow18: 76, yellow22: 93,
    white9: 42, white18: 80,
    rose9: 39, rose18: 76,
    platinum: 44, silver: 1.9, 'silver-tr': 2.6,
  } as Record<LetteredDesign['metal'], number>,
  roundUpToGBP: 5,
};

/** Ids the site offers that the engine does not know (reported in the console on load). */
export function checkCatalog(c: { fonts: { id: string }[]; metals: string[]; finishes: string[] }): string[] {
  const miss = (mine: readonly { id: string }[], theirs: string[], what: string) =>
    mine.filter((x) => !theirs.includes(x.id)).map((x) => `${what} "${x.id}"`);
  return [...miss(FONTS, c.fonts.map((f) => f.id), 'font'), ...miss(METALS, c.metals, 'metal'), ...miss(FINISHES, c.finishes, 'finish')];
}

const label = <T extends readonly { id: string; label: string }[]>(list: T, id: string) => list.find((x) => x.id === id)?.label ?? id;

export const lettered: RingDefinition<LetteredDesign> = {
  id: 'lettered',
  version: 3,
  name: 'Lettered',
  tagline: 'Rings built from the letters themselves',
  engine: 'lettered.js',
  defaults: LETTERED_DEFAULTS,
  viewDefaults: { surface: 'studio', pose: 'lying', exposure: 1, heat: false, load: 20, lens: 'standard', fov: 170 },
  schema: letteredSchema,
  designKeys: ['text', 'repeat', 'font', 'gap', 'uk', 'width', 'thick', 'shank', 'bandFit', 'metal', 'finish', 'bars', 'bevel', 'conns', 'noBars'],
  migrate,
  size: {
    key: 'uk',
    preview: PREVIEW_UK,
    options: SIZE_OPTIONS,
    /* volume grows roughly with the mid-line circumference of the band */
    volumeScale: (d, to) => {
      const from = d.uk ?? PREVIEW_UK, rmid = (uk: number) => ringDiameter(uk) / 2 + d.thick / 2;
      return rmid(to) / rmid(from);
    },
  },
  describe(d) {
    const word = shownText(d.text.trim(), d.font);
    return {
      title: word ? `Lettered ring · “${word}”` : 'Lettered plain band',
      details: [
        label(METALS, d.metal) + (d.finish === 'polished' ? '' : `, ${label(FINISHES, d.finish).toLowerCase()}`),
        `${d.width}\u00a0mm letters · ${d.thick}\u00a0mm deep${d.repeat ? ' · repeated' : ''}${d.conns.length ? ` · ${d.conns.length} connector${d.conns.length > 1 ? 's' : ''}` : ''}`,
      ],
    };
  },
  volumeBounds(d) {
    const rin = ringDiameter(d.uk ?? PREVIEW_UK) / 2, rout = rin + d.thick, annulus = Math.PI * (rout * rout - rin * rin);
    return [0.04 * annulus * d.width, 1.3 * annulus * (d.width + 0.6)];
  },
  grams(d, mm3) {
    const metal = METALS.find((m) => m.id === d.metal)!;
    return (mm3 / 1000) * metal.density;
  },
  price(d, mm3) {
    const gbp = PRICING.baseGBP + lettered.grams(d, mm3) * PRICING.ratePerGramGBP[d.metal] * PRICING.metalAllowance;
    return Math.ceil(gbp / PRICING.roundUpToGBP) * PRICING.roundUpToGBP * 100;
  },
  editableText: { key: 'text', clean: cleanText },
  checkCatalog,
};
