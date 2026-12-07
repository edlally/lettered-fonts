'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PanelProps, PartCardProps } from '@/components/configurator/types';
import { PartCardFrame } from '@/components/ui/PartCard';
import { Section, Segmented, Slider, Swatches, Tiles, Toggle } from '@/components/ui/controls';
import { formatPrice } from '@/lib/money';
import type { RingInfo } from '@/components/engine/types';
import {
  cleanText, FAMILY_DEFAULT, FINISHES, FONTS, GAPS, MAX_CONNECTORS, MAX_REMOVED_BARS, METAL_FAMILIES, METALS, pieceName, RANGES, removeBar,
  SIZE_OPTIONS, sizeAlso, TEXT_MAX, type MetalFamily, type MetalId,
} from '@/lib/rings/lettered';
import type { LENSES, POSES, SurfaceId } from '@/lib/studio';

type Id<T extends readonly { id: string }[]> = T[number]['id'];
type Conn = { k: number; y: number } | { l: number; x: number; y: number };
/** Everything the Lettered engine takes: the product (see LetteredDesign) plus the studio view. */
type LetteredParams = {
  text: string; repeat: boolean; font: Id<typeof FONTS>; gap: Id<typeof GAPS>; uk: number | null; width: number; thick: number; shank: number; bandFit: boolean;
  metal: Id<typeof METALS>; finish: Id<typeof FINISHES>; bars: boolean; bevel: boolean; conns: Conn[]; noBars: string[];
  surface: SurfaceId; pose: Id<typeof POSES>; exposure: number; heat: boolean; load: number;
  lens: Id<typeof LENSES>; fov: number;
};

const mm = (x: number) => `${x.toFixed(1)} mm`;

/** Width of the plain back band: `shank` is a % of the letter height (same sum as the engine's gumball label). */
const bandMM = (v: LetteredParams, r: RingInfo | null) => (v.shank / 100) * (r?.letterHeight ?? v.width);
/* Proportions has its own tab and the Studio tab went: the studio colours are three circles top left, by the render
   status (Configurator). Letter depth stays in Strength, letter height is in Design too, and the same depth is Band depth
   in Proportions (owner, 2026-12-04). */
type TabId = 'design' | 'strength' | 'proportions';
const TABS: { id: TabId; label: string }[] = [
  { id: 'design', label: 'Design' }, { id: 'strength', label: 'Strength' }, { id: 'proportions', label: 'Proportions' },
];
const SEC_TAB: Record<string, TabId> = {
  word: 'design', metal: 'design', lettering: 'design', size: 'design', stress: 'strength', supports: 'strength', proportions: 'proportions',
};

/** Why a connector can't be added right now (or null if it can; an empty string blocks without a message). A gap takes
    one wherever there is open space between its two pieces (a thin joint or a solid one); a closed gap never does. */
function connBlock(v: LetteredParams, r: RingInfo | null): string | null {
  if (v.conns.length >= MAX_CONNECTORS) return '';   // at the limit: the button just greys out (the owner had the message removed)
  if (r && !r.connSpots) {
    return 'There’s no open space left for a bar: every gap and space is closed or full.';   // a gap with an automatic bar still takes one (it replaces the bar)
  }
  return null;
}

/** The metal in two steps: the colour, then its grade (carat, or the kind of silver). Switching colour keeps the carat
    where that colour has it. */
function MetalPicker({ value, onChange }: { value: MetalId; onChange: (m: MetalId) => void }) {
  const m = METALS.find((x) => x.id === value) ?? METALS.find((x) => x.id === FAMILY_DEFAULT.yellow)!;
  const grades = METALS.filter((x) => x.family === m.family).map((x) => ({ id: x.id, label: x.grade }));
  const pickFamily = (f: MetalFamily) => {
    if (f === m.family) return;
    onChange(METALS.find((x) => x.family === f && x.grade === m.grade)?.id ?? FAMILY_DEFAULT[f]);
  };
  return (
    <>
      <Swatches label="Metal colour" options={METAL_FAMILIES} value={m.family} onChange={pickFamily} />
      {grades.length > 1 && <div className="gap-top"><Segmented label="Grade" options={grades} value={m.id} onChange={onChange} /></div>}
      {m.id === 'silver-tr' && <p className="note">Silver alloyed to resist tarnish, so it stays bright for longer.</p>}
    </>
  );
}

/** Metal colour, grade and finish. It sits right under the word field everywhere the word field is: the Design tab and
    the Lettering card (owner, 2026-12-05: "put the metal selection section under the word field in the ui. In all areas"). */
function MetalChoice({ v, update }: { v: LetteredParams; update: PanelProps['update'] }) {
  return (
    <>
      <MetalPicker value={v.metal} onChange={(metal) => update({ metal })} />
      <div className="gap-top"><Segmented label="Finish" options={FINISHES} value={v.finish} onChange={(finish) => update({ finish })} /></div>
    </>
  );
}

/** Ring size: UK, with the EU and US equivalents and the inside diameter beside each (owner, 2026-12-04); also editable in the bag. */
function SizePicker({ uk, onChange }: { uk: number | null; onChange: (uk: number | null) => void }) {
  return (
    <>
      <div className="select-wrap">
        <select className="select" value={uk == null ? '' : String(uk)} aria-label="Ring size"
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">Not sure yet</option>
          {SIZE_OPTIONS.map((o) => <option key={o.value} value={String(o.value)}>{`UK ${o.label}  ·  ${o.also}  ·  ${o.diameter}`}</option>)}
        </select>
      </div>
      {uk != null && <p className="note">UK · EU · US size · inside diameter.</p>}
    </>
  );
}

/** The lettering style: a tile per font, its sample drawn in that font (the engine registers the faces as RF-<id>). */
function StylePicker({ v, update }: { v: LetteredParams; update: PanelProps['update'] }) {
  return <Tiles label="Lettering style" options={FONTS} value={v.font} onChange={(font) => update({ font })}
    sample={(id) => (isLower(id) ? 'abc' : 'ABC')} fontOf={(id) => `"RF-${id}", system-ui, sans-serif`} />;
}
const isLower = (font: string) => !!FONTS.find((f) => f.id === font)?.lower;

/** The word, typed into a field (the panel's Word section and the Lettering card). Stored in capitals; a lower-case
    style shows it in lower case, as on the ring. */
function WordField({ text, onChange, compact = false, lower = false }: { text: string; onChange: (t: string) => void; compact?: boolean; lower?: boolean }) {
  return (
    <div className={`word-field${compact ? ' is-compact' : ''}${lower ? ' is-lower' : ''}`}>
      <input className="word" value={text} maxLength={TEXT_MAX} placeholder="TYPE HERE" autoComplete="off" spellCheck={false}
        aria-label="Your word" onChange={(e) => onChange(cleanText(e.target.value))} />
      <div className="word-meta">
        <span>{compact ? 'A–Z, 0–9 and & + - # / @ $' : 'Letters, numbers and & + - # / @ $'}</span>
        <span>{text.length}/{TEXT_MAX}</span>
      </div>
    </div>
  );
}

/** Placing a connector: the button, or what to do while the tool is on. */
function ConnectorTool({ v, ring, tool, setTool }: { v: LetteredParams; ring: RingInfo | null; tool: string | null; setTool: (t: 'connector' | null) => void }) {
  const block = connBlock(v, ring);
  if (tool === 'connector') {
    return (
      <div className="tool-on" role="status">
        <p>Click an open gap between two letters. Dashed lines show where the bar will go.</p>
        <button type="button" className="btn sm" onClick={() => setTool(null)}>Cancel</button>
      </div>
    );
  }
  return (
    <>
      <button type="button" className="btn sm block" disabled={block != null} onClick={() => setTool('connector')}>Add connector</button>
      {block && <p className="card-hint">{block}</p>}
    </>
  );
}

export function LetteredPanel(p: PanelProps) {
  const v = p.params as LetteredParams;
  const metal = METALS.find((m) => m.id === v.metal);
  const metals = <MetalChoice v={v} update={p.update} />;
  return <FullPanel {...p} v={v} word={<WordField text={v.text} lower={isLower(v.font)} onChange={(text) => p.update({ text })} />} metals={metals} metalLabel={metal?.label ?? ''} />;
}

function FullPanel(p: PanelProps & { v: LetteredParams; word: ReactNode; metals: ReactNode; metalLabel: string }) {
  const { v } = p;
  const r = p.ring;
  const s = p.structure;
  const shankApplies = !v.repeat && r?.mode === 'shank';
  const bodyRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<TabId>('design');
  useEffect(() => {
    if (!p.focus) return;
    const t = SEC_TAB[p.focus.section];
    if (t) setTab(t);
  }, [p.focus]);
  /* The Strength tab shows the stress colours on the ring while it is open (unless the customer turns them off),
     and hands the view back as it was when they leave. */
  const { update } = p;
  const autoHeat = useRef(false);
  const heatOn = v.heat;
  const heatRef = useRef(heatOn);
  useEffect(() => { heatRef.current = heatOn; }, [heatOn]);
  useEffect(() => {
    if (tab !== 'strength') return;
    if (!heatRef.current) { autoHeat.current = true; update({ heat: true }); }
    return () => { if (autoHeat.current) { autoHeat.current = false; update({ heat: false }); } };
  }, [tab, update]);
  const setHeat = (heat: boolean) => { autoHeat.current = false; update({ heat }); };
  useEffect(() => {
    if (!p.focus) return;
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-sec="${p.focus.section}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.classList.add('is-focus');
    const t = setTimeout(() => el.classList.remove('is-focus'), 1600);
    return () => clearTimeout(t);
  }, [p.focus]);

  /* thin joints are always reinforced (bars: true); the customer can only remove single bars, then restore them here */
  const need = s?.need ?? 0;
  const barsNote = !s || s.mode === 'plain' || s.joints === 0 ? 'No letter joints to reinforce.'
    : r?.barsChecking && s.weak ? 'Checking which joints need support…'
    : !v.bars ? (need ? `${need} joint${need > 1 ? 's' : ''} would need a bar.` : 'Every joint is already solid.')
    : s.bars ? null   // bars in place: no note (the owner had "N thin joints are reinforced…" removed)
    : need ? null   // bars removed or replaced by the customer's: the Restore button says enough
    : s.weak ? 'Thin joints checked: none needs a bar.' : 'Every joint is already solid.';

  const removed = (r?.bars ?? []).filter((b) => b.removed && !b.conn).length;
  const restoreBars = () => update({ noBars: [], bars: true });

  let i = 0;
  return (
    <>
      <div className="panel-head">
        <div className="tabs" role="tablist" aria-label="Options">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <button type="button" className="min-btn" onClick={p.onMinimise} aria-label="Minimise the options" title="Minimise">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </div>
      {p.selected && <div className="sheet-card" role="dialog" aria-label="Edit this part of the ring">{p.selected}</div>}
      <div className="panel-body" ref={bodyRef} key={tab}>
        {tab === 'design' && (<Section id="word" title="Word" index={i++}>{p.word}</Section>)}

        {tab === 'design' && (<Section id="metal" title="Metal" aside={p.metalLabel} index={i++}>{p.metals}</Section>)}

        {tab === 'design' && (<Section id="lettering" index={i++}>
          <StylePicker v={v} update={p.update} />
          <Toggle label="Repeat around the ring" checked={v.repeat} onChange={(repeat) => p.update({ repeat })} />
          {v.text.trim().includes(' ') && (
            <div className="row-label">
              <span>Between words</span>
              <Segmented label="Between words" options={GAPS} value={v.gap} onChange={(gap) => p.update({ gap })} />
            </div>
          )}
          <Toggle label="Mark the seams" hint="A fine line where letters meet" checked={v.bevel} onChange={(bevel) => p.update({ bevel })} />
          <Slider label="Letter height" {...RANGES.width} value={v.width} onChange={(width) => p.update({ width })} display={mm(v.width)} />
          {r && r.letterScale < 99 && <p className="note">Letters scaled to {r.letterScale}% to fit.</p>}
        </Section>)}

        {tab === 'design' && (<Section id="size" title="Ring size" aside={v.uk != null ? sizeAlso(v.uk) : undefined} index={i++}>
          <SizePicker uk={v.uk} onChange={(uk) => p.update({ uk })} />
        </Section>)}

        {tab === 'strength' && (<Section id="stress" title="Strength" index={i++}>
          <Slider label="Letter depth" {...RANGES.thick} value={v.thick} onChange={(thick) => p.update({ thick })} display={mm(v.thick)} />
          <Toggle label="Show stress on the ring" hint="Warm colours bend first" checked={v.heat} onChange={setHeat} />
          {v.heat && (<div className="legend" aria-hidden><i /><div><span>Low</span><span>Yield</span></div></div>)}
          <Slider label="Force" min={5} max={80} step={5} value={v.load} onChange={(load) => p.update({ load })} display={`${v.load} N`} />
          <p className="fine left">Indicative only.</p>
        </Section>)}

        {tab === 'strength' && (<Section id="supports" index={i++}>
          {barsNote && <p className="note first" role="status">{barsNote}</p>}
          {(removed > 0 || !v.bars) && (
            <button type="button" className="btn sm block" onClick={restoreBars}>{v.bars ? `Restore removed bar${removed > 1 ? 's' : ''} (${removed})` : 'Reinforce thin joints'}</button>
          )}
          <div className="conn-block">
            <div className="row-label"><span className="ink">Letter connectors</span>{!v.conns.length && <small>Bars you place yourself</small>}</div>
            <ConnectorTool v={v} ring={r} tool={p.tool} setTool={p.setTool} />
          </div>
        </Section>)}

        {tab === 'proportions' && (<Section id="proportions" title="Proportions" index={i++}>
          <Slider label="Letter height" {...RANGES.width} value={v.width} onChange={(width) => p.update({ width })} display={mm(v.width)} />
          <Slider label="Band width" {...RANGES.shank} value={v.shank} onChange={(shank) => p.update({ shank })} display={mm(bandMM(v, r))}
            disabled={!shankApplies} hint={shankApplies ? undefined : 'Only when the word doesn’t fill the ring'} />
          {/* back in Proportions (owner, 2026-12-04): the ring has one depth, so this is the same value as Letter depth in Strength */}
          <Slider label="Band depth" {...RANGES.thick} value={v.thick} onChange={(thick) => p.update({ thick })} display={mm(v.thick)} />
          {shankApplies && <Toggle label="Fit band to letters" checked={!!v.bandFit} onChange={(bandFit) => p.update({ bandFit })} />}
        </Section>)}
      </div>

      <div className="panel-foot">
        {r && !r.ok && (
          <p className="warn">Some letters don’t touch, so this ring would come apart. Try <b>Touch</b> between words, a wider band, or a connector (Strength tab).</p>
        )}
        <div className="buy">
          <div className={`price${p.pricePending ? ' is-pending' : ''}`} aria-live="polite">
            {p.price != null ? formatPrice(p.price) : '—'}
            <small>{p.grams != null ? `≈ ${p.grams.toFixed(1)} g${v.uk == null ? ' · size not chosen yet' : ''}` : 'Calculating'}</small>
          </div>
          <button type="button" className="btn primary" disabled={!p.canBuy || p.adding} onClick={p.onAddToBag}>
            {p.adding ? 'Adding…' : 'Add to bag'}
          </button>
        </div>
      </div>
    </>
  );
}

/** Card beside the part of the ring the customer clicked: the lettering, the plain back band, a connector, or an
    automatic bar. */
export function LetteredPartCard(p: PartCardProps) {
  const v = p.params as LetteredParams;
  const shankApplies = !v.repeat && p.ring?.mode === 'shank';
  if (p.part === 'bar') {
    const key = p.barKey, next = key ? removeBar(v.noBars ?? [], key, p.ring?.bars) : null;
    const remove = (thenPlace: boolean) => {
      if (!next) return;
      p.update({ noBars: next });
      p.onClose();
      if (thenPlace && v.conns.length < MAX_CONNECTORS) p.setTool('connector');
    };
    const info = p.ring?.bars?.find((b) => b.key === key);
    const pair = p.pair ? `${pieceName(p.pair.a)} and ${pieceName(p.pair.b)}` : 'these two pieces';
    const why = info?.why === 'touch' ? `${pair} barely touch`
      : info?.why === 'closing' ? `${pair} meet here to close the ring`
      : info?.why === 'strain' && info.strain > 0 ? `the joint between ${pair} takes about ${info.strain.toFixed(1)}× the stress of the rest of the ring`
      : `${pair} only touch over a short distance`;
    const y = info?.y;
    return (
      <PartCardFrame title="Bar" onClose={p.onClose}>
        <p className="card-hint">Added automatically: {why}, so a bar inside the ring holds them together.{v.conns.length < MAX_CONNECTORS ? ' Drag the arrows on the ring to move it up or down.' : ''}</p>
        {y != null && <div className="row-label gap-top"><span>Height</span><b className="num">{`${y >= 0 ? '+' : ''}${y.toFixed(2)} mm`}</b></div>}
        {next ? (
          <div className="btn-row">
            <button type="button" className="btn sm" onClick={() => remove(false)}>Remove</button>
            {v.conns.length < MAX_CONNECTORS && <button type="button" className="btn sm" onClick={() => remove(true)}>Place my own</button>}
          </div>
        ) : (
          <p className="card-hint">Up to {MAX_REMOVED_BARS} bars can be removed. Restore them in the Strength tab to remove others.</p>
        )}
      </PartCardFrame>
    );
  }
  if (p.part === 'conn') {
    const i = p.index ?? -1, placed = p.ring?.conns?.[i], c = v.conns[i];
    if (!c) return null;
    const y = placed?.ok ? placed.y : c.y;
    return (
      <PartCardFrame title="Connector" onClose={p.onClose}>
        <div className="row-label gap-top"><span>Height</span><b className="num">{`${y >= 0 ? '+' : ''}${y.toFixed(2)} mm`}</b></div>
        {placed && !placed.ok && <p className="card-hint">{placed.why === 'joined' ? 'The letters are joined all the way up here, so there’s no space for it with the current word.'
          : placed.why === 'twice' ? 'It overlaps another bar in this gap: move one of them up or down.'
          : placed.why === 'closed' ? `That space ${'l' in c ? 'inside the letter' : 'between the letters'} is closed now, so it can’t take a bar.`
          : 'No room for it here with the current letters.'}</p>}
        <div className="btn-row">
          <button type="button" className="btn sm" onClick={() => { p.update({ conns: v.conns.filter((_, j) => j !== i) }); p.onClose(); }}>Remove</button>
          {connBlock(v, p.ring) == null && <button type="button" className="btn sm" onClick={() => p.setTool('connector')}>Add another</button>}
        </div>
      </PartCardFrame>
    );
  }
  if (p.part === 'letters') {
    return (
      <PartCardFrame title="Lettering" onClose={p.onClose}>
        <p className="card-hint">{p.tool ? 'Placing a connector.' : p.editing ? 'Type to change the word on the ring, or here.' : 'Click the letters to type, or change the word here.'}</p>
        <div className="gap-top"><WordField compact text={v.text} lower={isLower(v.font)} onChange={(text) => p.update({ text })} /></div>
        <div className="row-label"><span>Metal</span><small>{METALS.find((m) => m.id === v.metal)?.label ?? ''}</small></div>
        <MetalChoice v={v} update={p.update} />
        <div className="row-label"><span>Style</span></div>
        <StylePicker v={v} update={p.update} />
        <Slider label="Letter height" {...RANGES.width} value={v.width} onChange={(width) => p.update({ width })} display={mm(v.width)} />
        <Slider label="Letter depth" {...RANGES.thick} value={v.thick} onChange={(thick) => p.update({ thick })} display={mm(v.thick)} />
        {v.text.trim().includes(' ') && (
          <div className="row-label">
            <span>Between words</span>
            <Segmented label="Between words" options={GAPS} value={v.gap} onChange={(gap) => p.update({ gap })} />
          </div>
        )}
        <div className="gap-top"><Toggle label="Repeat around the ring" checked={v.repeat} onChange={(repeat) => p.update({ repeat })} /></div>
        <Toggle label="Mark the seams" hint="A fine line where letters meet" checked={v.bevel} onChange={(bevel) => p.update({ bevel })} />
        <div className="gap-top"><ConnectorTool v={v} ring={p.ring} tool={p.tool} setTool={p.setTool} /></div>
      </PartCardFrame>
    );
  }
  return (
    <PartCardFrame title="Band" onClose={p.onClose}>
      <Slider label="Band width" {...RANGES.shank} value={v.shank} onChange={(shank) => p.update({ shank })} display={mm(bandMM(v, p.ring))}
        disabled={!shankApplies} hint={shankApplies ? undefined : 'Only when the word doesn’t fill the ring'} />
      <Slider label="Depth" {...RANGES.thick} value={v.thick} onChange={(thick) => p.update({ thick })} display={mm(v.thick)} />
      {shankApplies && <div className="gap-top"><Toggle label="Fit band to letters" checked={!!v.bandFit} onChange={(bandFit) => p.update({ bandFit })} /></div>}
      <p className="card-hint">Or drag the arrows on the ring.</p>
    </PartCardFrame>
  );
}
