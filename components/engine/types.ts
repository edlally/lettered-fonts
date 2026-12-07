/** Contract between the site and a headless ring engine (see engines/<id>/HANDOFF.md §10). */
export interface Insets { top?: number; right?: number; bottom?: number; left?: number }
export type RingPart = 'letters' | 'band' | 'conn' | 'bar';
export interface BBox { x0: number; y0: number; x1: number; y1: number }

export interface RingInfo {
  ok: boolean; pieces: number; mode: 'plain' | 'shank' | 'cyc'; diameter: number; letterHeight: number;
  letterScale: number; repeats: number; widthScale: number; shank: number | null;
  /** width of the plain back band (mm), when there is one */
  bandWidth?: number | null;
  /** connectors as placed: k = gap, y = height (mm) where it actually sits, ok = placed; a/b = the pieces it joins (a character,
      ' ' for a gap bar, 'band' for the back band). why, when not placed: 'joined' = the pieces are fused over the gap's
      whole height (no space between them), 'closed' = the space there is enclosed, 'twice' = no height left clear of the
      earlier connectors in the gap, 'room' = no height fits.
      An in-letter connector has l (piece) and x (0..1 across it) instead of k, b = null, and why 'closed' when the space
      between the strokes is enclosed. */
  conns?: { k?: number; l?: number; x?: number; y: number; ok: boolean; a: string | null; b: string | null; why: 'joined' | 'twice' | 'room' | 'closed' | null }[];
  /** places that could take a connector now: gaps with open space between their pieces, letters with an open space inside */
  connSpots?: number;
  /** every gap where an automatic bar is possible: on = drawn, removed = in noBars (key), conn = a connector took its place */
  /** automatic bars, one per gap that needs one: why = 'touch' (the pieces barely touch), 'closing' (the word goes all the
   *  way round and this joint, last letter to first, closes the ring), 'strain' (the joint is the ring's weak link in
   *  the stress check; strain = its peak over the rest of the ring), 'unknown' (check failed); y: height of its centre (mm) */
  /** the stress check for the automatic bars is still running for this shape (bars may still appear or go) */
  barsChecking?: boolean;
  bars?: { k: number; key: string; a: string; b: string; on: boolean; removed: boolean; conn: boolean; why: 'touch' | 'closing' | 'strain' | 'unknown' | null; strain: number; y: number }[];
}
/** weak = thin joints found; need = thin joints the stress check says need a bar; bars = automatic bars drawn */
export interface StructureInfo { mode: string; joints: number; weak: number; need: number; bars: number }
export type AnalysisInfo =
  | { state: 'busy' }
  | { state: 'done'; verdict: 'good' | 'marginal' | 'weak' | 'broken'; broken: boolean; safety: number; peakMPa: number; load: number;
      yieldMPa: number; bars: number; weakUnreinforced: number; worst: { a: string; b: string; mpa: number; bar: boolean } | null };
export interface StlStats { ok: boolean; triangles: number; volume_mm3: number; grams: number; file: string; bytes: number; shells: number }
export interface Delivery { how: 'saved' | 'file' | 'declined' | 'busy' | 'blocked' | 'none'; name?: string; code?: string }
export type StlEvent =
  | { phase: 'progress'; progress: number }
  | { phase: 'done'; stats: StlStats; delivery: Delivery }
  | { phase: 'error'; message: string };

export interface EngineEvents {
  ready: { id: string; version: number; state: Record<string, unknown> };
  busy: boolean;
  ring: RingInfo;
  structure: StructureInfo;
  analysis: AnalysisInfo;
  volume: { mm3: number };
  samples: { count: number; max: number };
  stl: StlEvent;
  interact: { kind: 'pointer' | 'zoom' };
  hover: { part: RingPart | null };
  /** index: a connector's position in the conns list, or an automatic bar's gap; key: the bar's noBars entry */
  select: { part: RingPart | null; index?: number; bbox?: BBox | null; caret?: number | null; a?: string; b?: string; key?: string };
  /** the placing tool turned on or off (full: no room for another connector) */
  tool: { tool: 'connector' | null; full?: boolean };
  /** a parameter the engine changed itself (e.g. band width from the gumball) */
  params: Record<string, unknown>;
  error: { message: string; recoverable?: boolean };
}
export type EngineEventType = keyof EngineEvents;
export type EngineListener = <T extends EngineEventType>(type: T, data: EngineEvents[T]) => void;

export interface RingEngineApi {
  id: string;
  version: number;
  set(patch: Record<string, unknown>): Record<string, unknown>;
  get(): Record<string, unknown>;
  /** shiftOnly: slide the ring over without framing it again (e.g. for a card opening beside it) */
  setInsets(insets: Insets, opts?: { shiftOnly?: boolean }): void;
  /** hover / click parts in 3D, gumball, caret (overlay canvas required) */
  setInteractive(on: boolean): void;
  setEditing(o: { active: boolean; caret?: number }): void;
  /** select a part; for 'conn', index is the connector's position in the conns list; for 'bar', the gap */
  select(part: RingPart | null, index?: number): BBox | null;
  /** 'connector': hover shows where a bar would go (dashed lines), a click places it */
  setTool(tool: 'connector' | null): void;
  /** screen boxes (CSS px) of the whole ring and of the selected part */
  layout(): { ring: BBox | null; part: BBox | null };
  setOverlayStyle(s: Partial<{ line: string; wall: string; ink: string; halo: string; accent: string; label: string; labelBg: string; font: string }>): void;
  snapshot(o?: { size?: number; type?: string; quality?: number; crop?: number }): Promise<Blob | null>;
  exportSTL(quality: number): Promise<StlStats | null>;
  saveSTLAgain(): Promise<Delivery>;
  catalog(): { fonts: { id: string; label: string; family: string }[]; metals: string[]; finishes: string[]; surfaces: string[] };
  dispose(): void;
}

export interface RingEngineFactory {
  id: string;
  version: number;
  mount(o: { canvas: HTMLCanvasElement; overlay?: HTMLCanvasElement | null; initial?: Record<string, unknown>; insets?: Insets; on: (type: string, data: unknown) => void }): RingEngineApi | null;
}

declare global {
  interface Window { RingEngines?: Record<string, RingEngineFactory> }
}
