import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

const trigger =
  'flex w-full items-center gap-2.5 rounded-xl bg-whip/10 px-[15px] py-[13px] text-left text-[15px] text-whip shadow-[inset_0_0_0_1px_var(--line-dark)] ' +
  'transition hover:bg-whip/15 focus-visible:bg-whip/15 focus-visible:shadow-[inset_0_0_0_2px_var(--whip)] focus-visible:outline-none ' +
  'aria-expanded:bg-whip/15 aria-expanded:shadow-[inset_0_0_0_2px_var(--whip)] disabled:cursor-not-allowed';
const panel =
  'absolute left-0 right-0 top-[calc(100%+8px)] z-[140] origin-top rounded-2xl bg-clay p-1.5 text-whip ' +
  'shadow-[0_0_0_1px_var(--line-dark),0_24px_60px_rgb(0_0_0/45%)] animate-[pop_.18s_cubic-bezier(.2,.9,.3,1.2)]';
/** keeps native `required` validation working: the browser can point its bubble at this */
const proxy = 'pointer-events-none absolute bottom-0 left-1/2 size-px opacity-0';

/** Close on outside pointer or Escape, returning focus to the trigger. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  useEffect(() => {
    if (open) requestAnimationFrame(() => root.current?.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }, [open]);
  const close = (refocus = true) => { setOpen(false); if (refocus) button.current?.focus(); };
  return { open, setOpen, close, root, button };
}

/** Tell the form something changed (the checkout listens for input events). */
const touch = (el: HTMLInputElement | null) => el?.dispatchEvent(new Event('input', { bubbles: true }));

const Chevron = ({ open }: { open: boolean }) => (
  <svg className={`ml-auto size-4 flex-none opacity-70 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export interface SelectOption { value: string; label: string; hint?: ReactNode }

export function Select({ label, name, options, value, onChange, placeholder = 'Choose…', required, className = '' }: {
  className?: string; label: string; name: string; options: SelectOption[]; value: string; onChange: (v: string) => void; placeholder?: string; required?: boolean;
}) {
  const { open, setOpen, close, root, button } = usePopover();
  const id = useId();
  const hidden = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const selected = options.findIndex(o => o.value === value);
  const [active, setActive] = useState(0);

  useEffect(() => { if (open) { setActive(Math.max(0, selected)); list.current?.focus(); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' }); }, [open, active, id]);

  const pick = (i: number) => {
    onChange(options[i].value);
    close();
    queueMicrotask(() => touch(hidden.current));
  };
  const onKey = (e: KeyboardEvent) => {
    const keys: Record<string, () => void> = {
      ArrowDown: () => setActive(a => Math.min(options.length - 1, a + 1)),
      ArrowUp: () => setActive(a => Math.max(0, a - 1)),
      Home: () => setActive(0),
      End: () => setActive(options.length - 1),
      Enter: () => pick(active),
      ' ': () => pick(active),
      Escape: () => close(),
      Tab: () => close(false),
    };
    if (keys[e.key]) { if (e.key !== 'Tab') e.preventDefault(); keys[e.key](); }
  };

  return (
    <div ref={root} className={`relative ${open ? 'z-[140]' : ''} ${className}`}>
      <span id={`${id}-label`}>{label}</span>
      <button
        ref={button} type="button" className={trigger}
        aria-haspopup="listbox" aria-expanded={open} aria-labelledby={`${id}-label ${id}-value`}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); } }}
      >
        <span id={`${id}-value`} className={`min-w-0 flex-1 truncate ${selected < 0 ? 'text-whip/45' : ''}`}>{selected < 0 ? placeholder : options[selected].label}</span>
        {selected >= 0 && options[selected].hint && <span className="text-sm text-whip-dim">{options[selected].hint}</span>}
        <Chevron open={open} />
      </button>
      <input ref={hidden} className={proxy} tabIndex={-1} aria-hidden="true" name={name} value={value} required={required} onChange={() => {}}
        onInvalid={() => button.current?.focus()} />
      {open && (
        <ul
          ref={list} role="listbox" tabIndex={-1} aria-labelledby={`${id}-label`} aria-activedescendant={`${id}-${active}`}
          className={`${panel} max-h-72 overflow-y-auto outline-none`} onKeyDown={onKey}
        >
          {options.map((o, i) => (
            <li
              key={o.value} id={`${id}-${i}`} role="option" aria-selected={i === selected}
              onPointerMove={() => setActive(i)} onClick={() => pick(i)}
              className={`flex cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2.5 text-[15px] ${i === active ? 'bg-whip/12' : ''}`}
            >
              <span className={`grid size-4 flex-none place-items-center rounded-full ${i === selected ? 'bg-sun' : 'shadow-[inset_0_0_0_1.5px_var(--line-dark)]'}`}>
                {i === selected && <i className="size-1.5 rounded-full bg-clay" />}
              </span>
              <span className="min-w-0 flex-1">{o.label}</span>
              {o.hint && <span className="text-sm text-whip-dim">{o.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- date picker (dates are YYYY-MM-DD strings, worked in UTC so time zones never shift them) ---------- */

const toKey = (d: Date) => d.toISOString().slice(0, 10);
const fromKey = (k: string) => new Date(`${k}T00:00:00Z`);
const addDays = (k: string, n: number) => { const d = fromKey(k); d.setUTCDate(d.getUTCDate() + n); return toKey(d); };
const monthOf = (k: string) => k.slice(0, 7);
const shiftMonth = (m: string, n: number) => { const d = fromKey(`${m}-01`); d.setUTCMonth(d.getUTCMonth() + n); return monthOf(toKey(d)); };
const clampKey = (k: string, min: string, max: string) => (k < min ? min : k > max ? max : k);
const fmt = (k: string, o: Intl.DateTimeFormatOptions) => fromKey(k).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

export function DatePicker({
  label, name, min, max, defaultValue, required, className = '',
  legend = 'Earliest available day', placeholder = 'Choose a date', clearable = false, start: firstMonth, onChange,
}: {
  className?: string; label: string; name: string; min: string; max: string; defaultValue: string; required?: boolean;
  /** note under the calendar about the dotted first day; null hides both */
  legend?: string | null;
  placeholder?: string;
  /** offer "No date" so an optional date can be emptied again */
  clearable?: boolean;
  /** the month shown first while no date is chosen */
  start?: string;
  onChange?: (value: string) => void;
}) {
  const { open, setOpen, close, root, button } = usePopover();
  const id = useId();
  const hidden = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(defaultValue);
  const home = value || clampKey(firstMonth ?? min, min, max);
  const [cursor, setCursor] = useState(home);
  const [view, setView] = useState(monthOf(home));

  useEffect(() => { if (open) { setCursor(home); setView(monthOf(home)); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (open) grid.current?.querySelector<HTMLButtonElement>(`[data-day="${cursor}"]`)?.focus(); }, [open, cursor, view]);

  const move = (k: string) => { const c = clampKey(k, min, max); setCursor(c); setView(monthOf(c)); };
  const pick = (k: string) => {
    setValue(k); onChange?.(k); close();
    queueMicrotask(() => touch(hidden.current));
  };
  const onKey = (e: KeyboardEvent) => {
    const keys: Record<string, () => void> = {
      ArrowLeft: () => move(addDays(cursor, -1)),
      ArrowRight: () => move(addDays(cursor, 1)),
      ArrowUp: () => move(addDays(cursor, -7)),
      ArrowDown: () => move(addDays(cursor, 7)),
      PageUp: () => move(`${shiftMonth(monthOf(cursor), -1)}-${cursor.slice(8)}`),
      PageDown: () => move(`${shiftMonth(monthOf(cursor), 1)}-${cursor.slice(8)}`),
      Escape: () => close(),
    };
    if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
  };

  // Monday-first grid of 6 weeks
  const first = fromKey(`${view}-01`);
  const start = addDays(`${view}-01`, -((first.getUTCDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const weeks = days[35].startsWith(view) ? 6 : 5;
  const canPrev = view > monthOf(min);
  const canNext = view < monthOf(max);
  const navBtn = 'grid size-9 place-items-center rounded-full transition hover:bg-whip/12 disabled:opacity-25 disabled:hover:bg-transparent';

  return (
    <div ref={root} className={`relative ${open ? 'z-[140]' : ''} ${className}`}>
      <span id={`${id}-label`}>{label}</span>
      <button
        ref={button} type="button" className={trigger} aria-haspopup="dialog" aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`} onClick={() => setOpen(o => !o)}
      >
        <svg className="size-[18px] flex-none opacity-70" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="3" y="4.5" width="14" height="12.5" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M3 8.5h14M7 2.5v3.5M13 2.5v3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <span id={`${id}-value`} className={value ? '' : 'text-whip/45'}>{value ? fmt(value, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) : placeholder}</span>
        <Chevron open={open} />
      </button>
      <input ref={hidden} className={proxy} tabIndex={-1} aria-hidden="true" name={name} value={value} required={required} onChange={() => {}} />
      {open && (
        <div role="dialog" aria-modal="false" aria-label={`Choose ${label.toLowerCase()}`} className={`${panel} p-3.5 sm:right-auto sm:w-[330px]`} onKeyDown={onKey}>
          <div className="mb-2 flex items-center justify-between">
            <button type="button" className={navBtn} disabled={!canPrev} onClick={() => setView(v => shiftMonth(v, -1))} aria-label="Previous month">
              <svg className="size-4" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M10 4l-4 4 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <b className="serif text-lg font-semibold" aria-live="polite">{fmt(`${view}-01`, { month: 'long', year: 'numeric' })}</b>
            <button type="button" className={navBtn} disabled={!canNext} onClick={() => setView(v => shiftMonth(v, 1))} aria-label="Next month">
              <svg className="size-4" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
          <div ref={grid} role="grid" className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map(w => <span key={w} role="columnheader" className="pb-1 text-[11px] uppercase tracking-wider text-whip-dim">{w}</span>)}
            {days.slice(0, weeks * 7).map(k => {
              const inMonth = k.startsWith(view);
              const off = k < min || k > max;
              const sel = k === value;
              return (
                <button
                  key={k} type="button" role="gridcell" data-day={k} disabled={off}
                  tabIndex={k === cursor ? 0 : -1} aria-selected={sel}
                  aria-label={fmt(k, { weekday: 'long', day: 'numeric', month: 'long' })}
                  onClick={() => pick(k)} onFocus={() => setCursor(k)}
                  className={`relative aspect-square rounded-full text-sm tabular-nums transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-whip
                    ${sel ? 'bg-whip font-semibold text-clay' : off ? 'cursor-default text-whip/20 line-through decoration-whip/20' : 'hover:bg-whip/12'}
                    ${!inMonth && !sel && !off ? 'text-whip/45' : ''}`}
                >
                  {Number(k.slice(8))}
                  {legend && k === min && !sel && <i className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-sun" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          {legend && (
            <p className="mt-2.5 flex items-center gap-1.5 px-1 text-xs text-whip-dim">
              <i className="size-1 rounded-full bg-sun" aria-hidden="true" /> {legend}
            </p>
          )}
          {clearable && value && (
            <button type="button" onClick={() => pick('')} className="mt-2 w-full rounded-xl py-2 text-sm text-whip-dim transition hover:bg-whip/10 hover:text-whip">
              No date
            </button>
          )}
        </div>
      )}
    </div>
  );
}
