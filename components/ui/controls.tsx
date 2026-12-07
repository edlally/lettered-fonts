'use client';

import { useId, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';

type Option<T extends string> = { id: T; label: string };

/** Arrow keys move the selection inside a radio group (roving focus). */
function useArrowKeys<T extends string>(options: readonly Option<T>[], value: T, onChange: (v: T) => void) {
  return (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const i = Math.max(0, options.findIndex((o) => o.id === value));
    const next = options[(i + dir + options.length) % options.length];
    onChange(next.id);
    const btn = e.currentTarget.querySelector<HTMLButtonElement>(`[data-id="${next.id}"]`);
    btn?.focus();
  };
}

export function Section({ id, title, aside, index = 0, children }: { id?: string; title?: string; aside?: ReactNode; index?: number; children: ReactNode }) {
  return (
    <section className="sec" data-sec={id} style={{ '--i': index } as CSSProperties}>
      {(title || aside != null) && (
        <header className="sec-head">
          {title && <h3>{title}</h3>}
          {aside != null && <span className="sec-aside">{aside}</span>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: readonly Option<T>[]; value: T; onChange: (v: T) => void }) {
  const keys = useArrowKeys(options, value, onChange);
  return (
    <div className="seg" role="radiogroup" aria-label={label} onKeyDown={keys}>
      {options.map((o) => (
        <button key={o.id} data-id={o.id} type="button" role="radio" aria-checked={o.id === value} tabIndex={o.id === value ? 0 : -1}
          className={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Swatches<T extends string>({ label, options, value, onChange, size = 'md' }: { label: string; options: readonly (Option<T> & { swatch: string })[]; value: T; onChange: (v: T) => void; size?: 'md' | 'lg' }) {
  const keys = useArrowKeys(options, value, onChange);
  return (
    <div className={`swatches swatches-${size}`} role="radiogroup" aria-label={label} onKeyDown={keys}>
      {options.map((o) => (
        <button key={o.id} data-id={o.id} type="button" role="radio" aria-checked={o.id === value} tabIndex={o.id === value ? 0 : -1}
          aria-label={o.label} title={o.label} className={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)}>
          <i style={{ background: o.swatch }} />
        </button>
      ))}
    </div>
  );
}

export function Tiles<T extends string>({ label, options, value, onChange, sample, fontOf }: { label: string; options: readonly Option<T>[]; value: T; onChange: (v: T) => void; sample: (id: T) => string; fontOf: (id: T) => string }) {
  const keys = useArrowKeys(options, value, onChange);
  return (
    <div className="tiles" role="radiogroup" aria-label={label} onKeyDown={keys} style={{ gridTemplateColumns: `repeat(${Math.min(5, options.length)}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.id} data-id={o.id} type="button" role="radio" aria-checked={o.id === value} tabIndex={o.id === value ? 0 : -1}
          className={`tile${o.id === value ? ' on' : ''}`} onClick={() => onChange(o.id)}>
          <b style={{ fontFamily: fontOf(o.id) }} aria-hidden>{sample(o.id)}</b>
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Slider({ label, min, max, step, value, onChange, display, disabled, hint }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; display?: ReactNode; disabled?: boolean; hint?: string }) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className={`slider${disabled ? ' is-off' : ''}`}>
      <div className="slider-top">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{display ?? value}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        style={{ '--p': `${pct}%` } as CSSProperties} onChange={(e) => onChange(+e.target.value)} />
      {hint && <small className="slider-hint">{hint}</small>}
    </div>
  );
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <label className="toggle" htmlFor={id}>
      <span className="toggle-text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-ui" aria-hidden />
    </label>
  );
}

