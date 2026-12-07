'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useBag } from '@/components/bag/BagProvider';
import type { AnalysisInfo, BBox, EngineListener, Insets, RingInfo, RingPart, StlEvent, StructureInfo } from '@/components/engine/types';
import { useRingEngine } from '@/components/engine/useRingEngine';
import { blobToDataURL, saveBlob } from '@/lib/download';
import { MAX_REMOVED_BARS, removeBar } from '@/lib/rings/lettered';
import { designOf, RINGS, type RingId } from '@/lib/rings/registry';
import type { AnyRing } from '@/lib/rings/types';
import { decodeDesign, encodeDesign } from '@/lib/share';
import { registerStlExporter } from '@/lib/stlExport';
import { ENGINE_VERSIONS } from '@/generated/engines';
import { asset, DEPLOY_TARGET } from '@/lib/site';
import { formatPrice } from '@/lib/money';
import { LENSES, SURFACES, type SurfaceId } from '@/lib/studio';
import { Swatches } from '@/components/ui/controls';
import { PANELS, PART_SECTION } from './panels';

/** STL mesh tolerance in mm for the files Checkout downloads (0.08: what the old Standard button used). */
const STL_TOLERANCE = 0.08;

/** Panel geometry. Must match --panel-w and the mobile sheet height in app/globals.css. */
const PANEL_W = 352;
const SHEET_VH = 0.5;
const MOBILE_BP = 900;
/** How long the ring is shown on its own before the options appear. */

type Phase = 'loading' | 'full';
type Selection = { part: RingPart; index?: number; pair?: { a: string; b: string } | null; barKey?: string; bbox: BBox | null; nonce: number };
const isPhone = () => window.innerWidth < MOBILE_BP;

/* ── The part card keeps clear of the ring ──
   While a card is open the ring makes room for it: the engine's left inset glides out by the card's width, so the ring
   slides over (keeping its size) and the card sits at the left. Every frame the engine also reports where the ring
   and the selected part are on screen; the card tries the four sides of the ring and the corners of the free area and
   takes the spot that covers the least of the ring, staying near the part, changing side only when that is clearly
   better, and glides there. Zoomed right in, when the ring fills the view, it waits in a corner. */
type Spot = { left: number; top: number; side: string };
const CARD_TOP = 84, CARD_BOTTOM = 84, CARD_M = 20, CARD_GAP = 22, CARD_ROOM = 292 + CARD_M + 12;
function cardSpot(ring: BBox | null, part: BBox | null, w: number, h: number, prev: string | null): Spot {
  const W = window.innerWidth, H = window.innerHeight, freeR = W - (layoutInsets(document.documentElement.dataset.panel === 'min').right ?? 0);
  const minX = CARD_M, maxX = Math.max(minX, freeR - CARD_M - w), minY = CARD_TOP, maxY = Math.max(minY, H - CARD_BOTTOM - h);
  const cx = (x: number) => Math.max(minX, Math.min(maxX, x)), cy = (y: number) => Math.max(minY, Math.min(maxY, y));
  if (!ring) return { left: minX, top: cy(96), side: 'none' };
  const focus = part ?? ring, fx = (focus.x0 + focus.x1) / 2, fy = (focus.y0 + focus.y1) / 2;
  /* beside the ring the card sits halfway across the room between the ring and the edge (as far from the ring as from
     the edge, never closer than CARD_GAP): the smaller the ring on screen, the wider the gap, so a zoomed-out ring and
     its card stay balanced (owner, 2026-12-04) */
  const gap = (room: number, size: number) => Math.max(CARD_GAP, (room - size) / 2);
  const opts: Spot[] = [
    { side: 'right', left: cx(ring.x1 + gap(freeR - ring.x1, w)), top: cy(fy - h / 2) },
    { side: 'left', left: cx(ring.x0 - gap(ring.x0, w) - w), top: cy(fy - h / 2) },
    { side: 'above', left: cx(fx - w / 2), top: cy(ring.y0 - gap(ring.y0 - minY, h) - h) },
    { side: 'below', left: cx(fx - w / 2), top: cy(ring.y1 + gap(H - CARD_BOTTOM - ring.y1, h)) },
    { side: 'tl', left: minX, top: minY }, { side: 'bl', left: minX, top: maxY },
    { side: 'tr', left: maxX, top: minY }, { side: 'br', left: maxX, top: maxY },
  ];
  const pad = 10, r = { x0: ring.x0 - pad, y0: ring.y0 - pad, x1: ring.x1 + pad, y1: ring.y1 + pad };
  let best: Spot = opts[0], bestScore = Infinity;
  for (const o of opts) {
    const ox = Math.max(0, Math.min(o.left + w, r.x1) - Math.max(o.left, r.x0)), oy = Math.max(0, Math.min(o.top + h, r.y1) - Math.max(o.top, r.y0));
    const covered = (ox * oy) / (w * h), dist = Math.hypot(o.left + w / 2 - fx, o.top + h / 2 - fy);
    const corner = o.side.length === 2 ? (covered > 0.6 ? -60 : 25) : 0;
    // desktop: the card prefers the left of the screen (owner, 2026-12-04); other sides only when the left would cover the ring
    const leftward = o.side === 'left' ? 0 : o.side === 'tl' || o.side === 'bl' ? 40 : 160;
    const score = covered * 1000 + dist * 0.08 + corner + leftward + (prev && o.side !== prev ? 30 : 0);
    if (score < bestScore) { bestScore = score; best = o; }
  }
  return best;
}

/** Screen space the UI covers; the engine frames the ring in what is left. With the panel minimised only the dock is
    left (a pill at the top right on desktop, at the bottom on phones). */
function layoutInsets(min = false): Insets {
  const w = window.innerWidth, h = window.innerHeight;
  if (w >= MOBILE_BP) return { right: min ? 0 : PANEL_W + Math.min(56, Math.max(20, w * 0.032)) + 24 };
  return { top: 56, bottom: min ? 72 : Math.round(h * SHEET_VH) + 12 };
}
const mixInsets = (a: Insets, b: Insets, k: number): Insets => {
  const o: Insets = {};
  for (const key of ['top', 'right', 'bottom', 'left'] as const) {
    const x = a[key] ?? 0, y = b[key] ?? 0;
    if (x || y) o[key] = Math.round(x + (y - x) * k);
  }
  return o;
};

function readSharedDesign(ringId: string): Record<string, unknown> | null {
  try {
    const token = new URLSearchParams(window.location.search).get('d');
    const dec = token ? decodeDesign(token) : null;
    return dec && dec.ringId === ringId ? dec.design : null;
  } catch {
    return null;
  }
}

export function Configurator({ ringId }: { ringId: RingId }) {
  const def = RINGS[ringId] as AnyRing;
  const { Panel, PartCard } = PANELS[ringId];
  const bag = useBag();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const editRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const statusTimer = useRef(0);
  const sharedRef = useRef<Record<string, unknown> | null>(null);
  const revealedRef = useRef(false);

  const [params, setParams] = useState<Record<string, unknown>>(() => ({ ...def.defaults, ...def.viewDefaults }));
  const [phase, setPhase] = useState<Phase>('loading');
  const [visible, setVisible] = useState(false);
  const [ring, setRing] = useState<RingInfo | null>(null);
  const [structure, setStructure] = useState<StructureInfo | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisInfo | null>(null);
  const [volume, setVolume] = useState<number | null>(null);
  const [pricePending, setPricePending] = useState(true);
  const [stl, setStl] = useState<StlEvent | null>(null);
  const [adding, setAdding] = useState(false);
  const [hint, setHint] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [tool, setToolState] = useState<'connector' | null>(null);
  const [editing, setEditing] = useState(false);
  const [focus, setFocus] = useState<{ section: string; nonce: number } | null>(null);
  const hintText = def.editableText ? 'Click the letters to type · Drag to rotate' : 'Click the ring to edit · Drag to rotate';
  /* the options panel can be minimised to a small dock; the ring glides into the space it leaves */
  const [minimised, setMinimised] = useState(false);
  const minRef = useRef(false);
  const minK = useRef(0);
  /* extra left inset while the part card is open (CSS px, glides) */
  const roomRef = useRef(0);
  const insetsNow = useCallback((): Insets => {
    const b = minK.current <= 0 ? layoutInsets(false) : minK.current >= 1 ? layoutInsets(true) : mixInsets(layoutInsets(false), layoutInsets(true), minK.current);
    return roomRef.current > 0 ? { ...b, left: (b.left ?? 0) + Math.round(roomRef.current) } : b;
  }, []);
  const paramsRef = useRef(params);
  useEffect(() => {
    paramsRef.current = params;
  }, [params]);
  const stlProgress = useRef<((p: number) => void) | null>(null);

  const say = useCallback((msg: string) => setToast(msg), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  /* subtle render status: visible only while it changes */
  const status = useCallback((text: string | null) => {
    const el = statusRef.current;
    if (!el) return;
    window.clearTimeout(statusTimer.current);
    if (!text) {
      el.classList.remove('is-on');
      return;
    }
    el.textContent = text;
    el.classList.add('is-on');
    statusTimer.current = window.setTimeout(() => el.classList.remove('is-on'), 1400);
  }, []);

  const reveal = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    setVisible(true);
  }, []);

  const onEvent: EngineListener = (type, data) => {
    switch (type) {
      case 'ready': {
        const state = (data as { state: Record<string, unknown> }).state;
        if (process.env.NODE_ENV !== 'production' && def.checkCatalog && apiRef.current) {
          const drift = def.checkCatalog(apiRef.current.catalog());
          if (drift.length) console.warn(`[${def.id}] options the engine does not know: ${drift.join(', ')}`);
        }
        // a null product value means "not chosen yet" (the ring size): the engine draws a preview value but the design keeps null
        setParams((p) => Object.fromEntries(Object.keys(p).map((k) => [k, k in state && p[k] !== null ? state[k] : p[k]])));
        setPhase('full');
        window.setTimeout(reveal, 900);
        break;
      }
      case 'busy':
        if (data) {
          setPricePending(true);
          status('Shaping');
        }
        break;
      case 'ring': setRing(data as RingInfo); break;
      case 'structure': setStructure(data as StructureInfo); break;
      case 'analysis': setAnalysis(data as AnalysisInfo); break;
      case 'volume':
        setVolume((data as { mm3: number }).mm3);
        setPricePending(false);
        break;
      case 'samples': {
        const { count, max } = data as { count: number; max: number };
        if (count >= 6) reveal();
        if (count > 0 && count < max) status(`Rendering · ${count}`);
        else if (count >= max) status(null);
        break;
      }
      case 'stl': {
        const e = data as StlEvent;
        setStl(e);
        if (e.phase === 'progress') stlProgress.current?.(e.progress);
        break;
      }
      case 'params': setParams((p) => ({ ...p, ...(data as Record<string, unknown>) })); break;
      case 'select': {
        const s = data as { part: RingPart | null; index?: number; bbox?: BBox | null; caret?: number | null; a?: string; b?: string; key?: string };
        if (!s.part) {
          closeSelection(false);
          break;
        }
        setSelection({ part: s.part, index: s.index, pair: s.a != null && s.b != null ? { a: s.a, b: s.b } : null, barKey: s.key, bbox: s.bbox ?? null, nonce: Date.now() });
        if (isPhone()) {
          setMinimised(false);
          setFocus({ section: PART_SECTION[s.part] ?? s.part, nonce: Date.now() });
        } else if (s.part === 'letters' || s.part === 'band') {
          // desktop: one at a time: the Lettering / Band card tucks the panel away; closing the card brings it back
          // (owner, 2026-12-04)
          setMinimised(true);
        }
        if (s.part === 'letters' && def.editableText) beginEditing(s.caret ?? null);
        else editRef.current?.blur();
        setHint(false);
        break;
      }
      case 'interact': setHint(false); break;
      case 'tool': {
        const t = data as { tool: 'connector' | null; full?: boolean };
        setToolState(t.tool);
        if (t.full) say('That’s as many connectors as one ring can take.');
        break;
      }
      case 'error': {
        const e = data as { message: string; recoverable?: boolean };
        if (e.recoverable) say(e.message);
        else setFatal(e.message);
        break;
      }
    }
  };

  const apiRef = useRingEngine({
    ringId,
    // the version stamp makes browsers fetch a new engine after every rebuild (the static preview is republished whole instead)
    src: asset(`engines/${def.engine}`) + (DEPLOY_TARGET === 'server' && ENGINE_VERSIONS[def.id] ? `?v=${ENGINE_VERSIONS[def.id]}` : ''),
    canvasRef,
    overlayRef,
    initial: () => {
      sharedRef.current = readSharedDesign(ringId);
      return { ...def.defaults, ...def.viewDefaults, ...(sharedRef.current ?? {}) };
    },
    insets: layoutInsets,
    onEvent,
  });

  /* keep the ring framed beside the panel */
  useEffect(() => {
    const onResize = () => {
      apiRef.current?.setInsets(layoutInsets(minRef.current));
      apiRef.current?.setInsets(insetsNow(), { shiftOnly: true });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [apiRef, insetsNow]);

  const uiOn = phase === 'full';
  useEffect(() => {
    document.documentElement.dataset.ui = uiOn ? 'on' : 'off';
    if (!uiOn) return;
    setHint(true);
    const t = setTimeout(() => setHint(false), 7000);
    return () => clearTimeout(t);
  }, [uiOn]);

  useEffect(() => {
    minRef.current = minimised;
    document.documentElement.dataset.panel = minimised ? 'min' : 'open';
    const api = apiRef.current;
    if (!api) return;
    api.setInsets(layoutInsets(minimised));                  // the zoom eases to frame the ring in the new space
    api.setInsets(insetsNow(), { shiftOnly: true });         // the shift glides there frame by frame (above)
  }, [minimised, apiRef, insetsNow]);
  const minimise = useCallback(() => setMinimised(true), []);

  /* clicking the ring in 3D: on as soon as the options appear (the part card waits for the full panel) */
  const full = phase === 'full';
  useEffect(() => {
    apiRef.current?.setInteractive(uiOn);
  }, [uiOn, apiRef]);

  /* typing on the ring: a hidden input holds the word; the engine draws the caret on the letters */
  const beginEditing = useCallback((caret: number | null) => {
    const el = editRef.current, key = def.editableText?.key;
    if (!el || !key) return;
    const text = String(paramsRef.current[key] ?? '');
    const c = Math.max(0, Math.min(caret ?? text.length, text.length));
    el.value = text;
    el.focus({ preventScroll: true });
    el.setSelectionRange(c, c);
    setEditing(true);
    apiRef.current?.setEditing({ active: true, caret: c });
  }, [def, apiRef]);
  const syncCaret = useCallback(() => {
    const el = editRef.current;
    if (el && document.activeElement === el) apiRef.current?.setEditing({ active: true, caret: el.selectionStart ?? el.value.length });
  }, [apiRef]);
  const onEditInput = useCallback((e: FormEvent<HTMLInputElement>) => {
    const el = e.currentTarget, et = def.editableText;
    if (!et) return;
    const raw = el.value, at = el.selectionStart ?? raw.length;
    const value = et.clean(raw), caret = Math.min(et.clean(raw.slice(0, at)).length, value.length);
    if (value !== raw) {
      el.value = value;
      el.setSelectionRange(caret, caret);
    }
    setParams((p) => ({ ...p, [et.key]: value }));
    apiRef.current?.set({ [et.key]: value });
    apiRef.current?.setEditing({ active: true, caret });
  }, [def, apiRef]);
  const closeSelection = useCallback((tellEngine = true) => {
    if (tellEngine) apiRef.current?.select(null);
    editRef.current?.blur();
    // closing a part's card (×, Esc, a click off the ring) brings back a minimised panel (owner, 2026-12-04)
    if (selectionRef.current && minRef.current) setMinimised(false);
    // and ends a connector tool it started (Add connector on the card): otherwise the tool stayed on with no card and
    // the cursor stayed "not allowed" over the ring (owner, 2026-12-04)
    apiRef.current?.setTool(null);
    setToolState(null);
    setSelection(null);
    setEditing(false);
  }, [apiRef]);
  /* the connector tool: hover the ring to see where a bar would go, click to place it */
  const setTool = useCallback((t: 'connector' | null) => {
    if (t) {
      editRef.current?.blur();
      setEditing(false);
    }
    apiRef.current?.setTool(t);
    setToolState(t);
  }, [apiRef]);
  useEffect(() => {
    if (!selection && !tool) return;
    const onKey = (e: KeyboardEvent) => {
      const typing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLSelectElement;
      if (e.key === 'Escape' && tool) setTool(null);
      else if (e.key === 'Escape' && document.activeElement !== editRef.current) closeSelection();
      else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && selection?.part === 'conn' && selection.index != null) {
        e.preventDefault();
        const list = (paramsRef.current.conns as { k: number; y: number }[] | undefined) ?? [];
        const conns = list.filter((_, j) => j !== selection.index);
        closeSelection();
        setParams((p) => ({ ...p, conns }));
        apiRef.current?.set({ conns });
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && selection?.part === 'bar' && selection.barKey) {
        // an automatic bar: remember it as removed (the Strength tab can restore it)
        e.preventDefault();
        const noBars = removeBar((paramsRef.current.noBars as string[] | undefined) ?? [], selection.barKey, ring?.bars);
        if (!noBars) { say(`Up to ${MAX_REMOVED_BARS} bars can be removed. Restore them in the Strength tab to remove others.`); return; }
        closeSelection();
        setParams((p) => ({ ...p, noBars }));
        apiRef.current?.set({ noBars });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selection, tool, closeSelection, setTool, apiRef, ring, say]);

  /* overlay colours follow the studio surface: very dark grey on light floors, soft light grey on Onyx */
  const tone = SURFACES.find((s) => s.id === params.surface)?.tone ?? 'light';
  useEffect(() => {
    const font = `500 12px ${getComputedStyle(document.body).fontFamily}`;
    apiRef.current?.setOverlayStyle(tone === 'dark'
      ? { line: 'rgba(228,225,219,0.85)', wall: 'rgba(255,255,255,0.05)', ink: '#f2efe9', halo: 'rgba(20,19,18,0.75)', label: '#f2efe9', labelBg: 'rgba(28,27,26,0.85)', font }
      : { line: 'rgba(38,38,40,0.92)', wall: 'rgba(38,38,40,0.045)', ink: '#1d1d1f', halo: 'rgba(255,255,255,0.9)', label: '#1d1d1f', labelBg: 'rgba(255,255,255,0.88)', font });
  }, [tone, visible, apiRef]);

  /* returning from a cancelled Stripe checkout */
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('checkout') !== 'cancelled') return;
    q.delete('checkout');
    window.history.replaceState(null, '', window.location.pathname + (q.size ? `?${q}` : ''));
    say('Checkout cancelled — your bag is still here.');
    bag.open();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* surface tone drives the page background and the light/dark glass */
  const surface = String(params.surface ?? '');
  useEffect(() => {
    const meta = SURFACES.find((s) => s.id === surface);
    if (!meta) return;
    document.documentElement.dataset.tone = meta.tone;
    document.documentElement.style.setProperty('--stage-bg', meta.bg);
  }, [surface]);

  const selectionRef = useRef(selection);
  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);
  const update = useCallback((patch: Record<string, unknown>) => {
    // removing a connector renumbers the rest: let go of a selected one first
    const before = paramsRef.current.conns as unknown[] | undefined;
    if (Array.isArray(patch.conns) && before && patch.conns.length < before.length && selectionRef.current?.part === 'conn') closeSelection();
    if (Array.isArray(patch.noBars) && selectionRef.current?.part === 'bar') closeSelection();
    setParams((p) => ({ ...p, ...patch }));
    // a size set back to "not chosen yet": the engine draws the preview size again
    const sz = def.size;
    apiRef.current?.set(sz && sz.key in patch && patch[sz.key] == null ? { ...patch, [sz.key]: sz.preview } : patch);
  }, [apiRef, closeSelection, def]);

  /* prebuild checkout (owner, 2026-12-04): the bag asks for each ring's STL. A bag design that differs from the one on
     screen is set on the engine for the export (its rebuild finishes first) and the screen's design is put back after. */
  useEffect(() => registerStlExporter(async (ringId, bagDesign, onProgress) => {
    const api = apiRef.current;
    if (!api || ringId !== def.id) return { ok: false, message: 'Open this ring in the studio to download its file.' };
    const now = paramsRef.current, sz = def.size;
    const same = def.designKeys.every((k) => JSON.stringify(now[k] ?? null) === JSON.stringify(bagDesign[k] ?? null));
    stlProgress.current = onProgress ?? null;
    try {
      if (!same) api.set(bagDesign);
      const stats = await api.exportSTL(STL_TOLERANCE);
      return stats ? { ok: true, file: stats.file, grams: stats.grams } : { ok: false, message: 'The 3D file could not be built. Please try again.' };
    } finally {
      stlProgress.current = null;
      if (!same) {
        const back = Object.fromEntries(def.designKeys.map((k) => [k, now[k]]));
        api.set(sz && back[sz.key] == null ? { ...back, [sz.key]: sz.preview } : back);
      }
    }
  }), [apiRef, def]);

  /* part card: shown on desktop once the full panel is up; it fades out instead of vanishing */
  const cardWanted = full && !!selection && !isPhone();
  /* phones have no room beside the ring: a tapped bar or connector gets its card at the top of the sheet instead
     (the lettering and the band map to sections of the panel) */
  const sheetSel = full && selection && (selection.part === 'conn' || selection.part === 'bar') && isPhone() ? selection : null;
  const [card, setCard] = useState<{ sel: Selection; leaving: boolean } | null>(null);
  useEffect(() => {
    if (cardWanted && selection) {
      setCard({ sel: selection, leaving: false });
      return;
    }
    setCard((c) => (c ? { ...c, leaving: true } : c));
    const t = setTimeout(() => setCard((c) => (c?.leaving ? null : c)), 240);
    return () => clearTimeout(t);
  }, [cardWanted, selection]);
  const cardRef = useRef<HTMLDivElement>(null);
  const cardWantRef = useRef(false);
  useEffect(() => {
    cardWantRef.current = cardWanted;
  }, [cardWanted]);
  useEffect(() => {
    let raf = 0, last = performance.now(), side: string | null = null;
    let at: { x: number; y: number } | null = null;
    let shown = '';
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const api = apiRef.current;
      if (!api) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // the ring makes room for the card (and takes it back when the card closes)
      const room = cardWantRef.current && !isPhone() ? CARD_ROOM : 0;
      let moved = false;
      if (roomRef.current !== room) {
        roomRef.current += (room - roomRef.current) * (1 - Math.exp(-dt * 18));
        if (Math.abs(room - roomRef.current) < 1.5) roomRef.current = room;
        moved = true;
      }
      // and glides into the space the panel leaves when it is minimised (and back)
      const mk = minRef.current ? 1 : 0;
      if (minK.current !== mk) {
        minK.current += (mk - minK.current) * (1 - Math.exp(-dt * 9));
        if (Math.abs(mk - minK.current) < 0.004) minK.current = mk;
        moved = true;
      }
      if (moved) api.setInsets(insetsNow(), { shiftOnly: true });
      const el = cardRef.current;
      if (!el) {
        at = null;
        side = null;
        shown = '';
        return;
      }
      const L = api.layout();
      const spot = cardSpot(L.ring, L.part, el.offsetWidth, el.offsetHeight, side);
      side = spot.side;
      if (!at) at = { x: spot.left, y: spot.top };
      else {
        const k = 1 - Math.exp(-dt * 16);
        at.x += (spot.left - at.x) * k;
        at.y += (spot.top - at.y) * k;
      }
      // written only when it moves: an unchanged card costs no style work while the page sits still
      const tf = `translate3d(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px, 0)`;
      if (tf !== shown) el.style.transform = shown = tf;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [apiRef, insetsNow]);

  const designResult = useMemo(() => designOf(def, params), [def, params]);
  const design = designResult.success ? (designResult.data as Record<string, unknown>) : null;
  const price = design && volume != null ? def.price(design, volume) : null;
  const grams = design && volume != null ? def.grams(design, volume) : null;
  const canBuy = !!design && !!ring?.ok && price != null && !pricePending;

  const onAddToBag = useCallback(async () => {
    const api = apiRef.current;
    if (!api || !design || volume == null || !canBuy) return;
    setAdding(true);
    try {
      const blob = await api.snapshot({ size: 360, type: 'image/jpeg', quality: 0.86 });
      const thumb = blob ? await blobToDataURL(blob) : null;
      const { title, details } = def.describe(design);
      bag.add({ ringId: def.id, ringVersion: def.version, design, volumeMm3: volume, price: def.price(design, volume), title, details, thumb });
      bag.open();
    } finally {
      setAdding(false);
    }
  }, [apiRef, design, volume, canBuy, def, bag]);

  const slug = String(params.text ?? '').trim().replace(/[^A-Z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'ring';
  const actions = useMemo(() => ({
    saveImage: async () => {
      const blob = await apiRef.current?.snapshot();
      if (!blob) return;
      const r = await saveBlob(blob, `${def.id}-${slug}.png`);
      if (r === 'failed') say('The image could not be saved here.');
    },
    downloadSTL: (q: number) => { void apiRef.current?.exportSTL(q); },
    copyLink: async () => {
      if (!design) return;
      const url = `${window.location.origin}${window.location.pathname}?d=${encodeDesign(def.id, def.version, design)}`;
      try {
        await navigator.clipboard.writeText(url);
        say('Link copied');
      } catch {
        say('Copying is not available here.');
      }
    },
  }), [apiRef, def, slug, design, say]);

  return (
    <>
      <div className="stage">
        <canvas id="gl" ref={canvasRef} className={visible ? 'is-visible' : ''} aria-label={`3D preview of your ${def.name} ring. Drag to rotate, scroll or pinch to zoom, click a part to edit it.`} role="img" />
        <canvas className="overlay" ref={overlayRef} aria-hidden />
        <div className={`loader${visible ? ' is-done' : ''}`} aria-hidden><i /></div>
      </div>

      <div className={`panel${uiOn ? ' is-in' : ''}${phase === 'full' ? ' is-full' : ''}${minimised ? ' is-min' : ''}`} aria-hidden={!uiOn || minimised} inert={!uiOn || minimised}>
        {uiOn && (
          <Panel
            params={params}
            update={update}
            ring={ring}
            structure={structure}
            analysis={analysis}
            price={price}
            grams={grams}
            pricePending={pricePending}
            canBuy={canBuy}
            adding={adding}
            onAddToBag={onAddToBag}
            stl={stl}
            focus={focus}
            tool={tool}
            setTool={setTool}
            actions={actions}
            onMinimise={minimise}
            selected={sheetSel ? (
              <PartCard key={sheetSel.nonce} part={sheetSel.part} index={sheetSel.index} pair={sheetSel.pair} barKey={sheetSel.barKey} params={params} update={update}
                ring={ring} structure={structure} editing={editing} onClose={() => closeSelection()} tool={tool} setTool={setTool} />
            ) : null}
          />
        )}
      </div>
      {uiOn && (
        <button type="button" className={`dock${minimised ? ' is-on' : ''}`} onClick={() => { if (selectionRef.current) closeSelection(); setMinimised(false); }} aria-hidden={!minimised} tabIndex={minimised ? 0 : -1}
          aria-label="Show the ring options">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M2 4h7M12 4h2M2 8h2M7 8h7M2 12h9M14 12h0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><circle cx="10.5" cy="4" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><circle cx="5.5" cy="8" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><circle cx="12.5" cy="12" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
          <span>Customise</span>
          {price != null && <span className="dock-price">{formatPrice(price)}</span>}
        </button>
      )}

      {def.editableText && (
        <input
          ref={editRef}
          className="ghost-input"
          aria-label="Edit the word on the ring"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={64}
          style={selection?.bbox ? { left: selection.bbox.x0, top: selection.bbox.y0 } : undefined}
          onInput={onEditInput}
          onKeyUp={syncCaret}
          onSelect={syncCaret}
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeSelection();
            else if (e.key === 'Enter') e.currentTarget.blur();
          }}
          onBlur={() => {
            setEditing(false);
            apiRef.current?.setEditing({ active: false });
          }}
        />
      )}

      {card && (
        <div ref={cardRef} className={`part-card-pos${card.leaving ? ' is-leaving' : ''}`}>
          <div key={card.sel.nonce} className="part-card" role="dialog" aria-label="Edit this part of the ring">
            <PartCard part={card.sel.part} index={card.sel.index} pair={card.sel.pair} barKey={card.sel.barKey} params={params} update={update} ring={ring} structure={structure}
              editing={editing} onClose={() => closeSelection()} tool={tool} setTool={setTool} />
          </div>
        </div>
      )}

      {uiOn && 'lens' in params && (
        <div className="viewbar" role="toolbar" aria-label="View">
          <div className="seg" role="radiogroup" aria-label="Lens">
            {LENSES.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={params.lens === l.id} className={params.lens === l.id ? 'on' : ''} onClick={() => update({ lens: l.id })}>{l.label}</button>
            ))}
          </div>
        </div>
      )}

      <div className="status" ref={statusRef} aria-hidden />
      {/* the studio colours, in place of the Studio tab (owner, 2026-12-04): in the top-left corner, with the render
          status just under them (owner, 2026-12-05) */}
      {uiOn && 'surface' in params && (
        <div className="surface-dots">
          <Swatches label="Studio colour" options={SURFACES} value={params.surface as SurfaceId} onChange={(surface) => update({ surface })} />
        </div>
      )}
      <p className={`hint${hint ? ' is-on' : ''}`} aria-hidden>{hintText}</p>
      <div className={`toast${toast ? ' is-on' : ''}`} role="status" aria-live="polite">{toast}</div>
      {fatal && (
        <div className="fatal" role="alert">
          <div>
            <h2>The 3D preview can’t run here</h2>
            <p>{fatal}</p>
            <p className="fine">Try a recent version of Chrome, Edge, Firefox or Safari.</p>
          </div>
        </div>
      )}
    </>
  );
}
