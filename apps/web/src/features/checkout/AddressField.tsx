import { useEffect, useId, useRef, useState } from 'react';

/**
 * Street-address input with live suggestions from Photon (OpenStreetMap search,
 * free, no API key). Results are biased to Lagos and limited to Nigeria.
 * Customers can always ignore the suggestions and type freely.
 */
const ENDPOINT = 'https://photon.komoot.io/api/';
const LAGOS = { lat: 6.5244, lon: 3.3792 };
const NIGERIA_BBOX = '2.6,4.2,14.7,13.9';
const MIN_CHARS = 3;
const DEBOUNCE_MS = 350;
const TIMEOUT_MS = 8000;

type Suggestion = ReturnType<typeof format>;
/** shared across mounts so retyping a query is instant */
const cache = new Map<string, Suggestion[]>();

async function search(q: string): Promise<Suggestion[]> {
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit) return hit;
  const url = `${ENDPOINT}?q=${encodeURIComponent(q)}&limit=6&lang=en&lat=${LAGOS.lat}&lon=${LAGOS.lon}&bbox=${NIGERIA_BBOX}`;
  // older iOS Safari has no AbortSignal.timeout()
  const res = await fetch(url, { signal: 'timeout' in AbortSignal ? AbortSignal.timeout(TIMEOUT_MS) : undefined });
  if (!res.ok) throw new Error(`photon ${res.status}`);
  const data: { features: PhotonFeature[] } = await res.json();
  const seen = new Set<string>();
  const list = data.features
    .filter(f => f.properties.country === 'Nigeria')
    .map(f => format(f.properties))
    .filter(o => o.title && !seen.has(o.full) && seen.add(o.full))
    .slice(0, 5);
  cache.set(key, list);
  return list;
}

interface PhotonFeature {
  properties: Record<string, string | undefined>;
}

/** "12 Admiralty Way, Lekki Phase I, Eti Osa, Lagos" from a Photon result. */
function format(p: PhotonFeature['properties']): { title: string; detail: string; full: string } {
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const title = p.name && p.name !== p.street ? p.name : street || p.name || '';
  const area = [p.name && p.name !== p.street ? street : '', p.district, p.locality, p.city, p.county, p.state]
    .filter((v, i, all) => v && v !== title && all.indexOf(v) === i) as string[];
  return { title, detail: area.join(', '), full: [title, ...area].join(', ') };
}

export function AddressField({ name, inputClass, required, disabled }: {
  name: string; inputClass: string; required?: boolean; disabled?: boolean;
}) {
  const [value, setValue] = useState('');
  const [options, setOptions] = useState<Suggestion[]>([]);
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const picked = useRef(false);
  /** newest request sent / newest result shown: slow lookups are never cancelled,
   *  so results keep arriving while people type, but an older one never replaces a newer one */
  const sent = useRef(0);
  const shown = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    if (picked.current) { picked.current = false; setLoading(false); return; }
    const q = value.trim();
    if (q.length < MIN_CHARS) { setOptions([]); setNote(''); setLoading(false); shown.current = ++sent.current; return; }
    const t = setTimeout(() => {
      const n = ++sent.current;
      setLoading(true);
      search(q)
        .then(list => {
          if (n < shown.current || picked.current) return;
          shown.current = n;
          setOptions(list); setActive(-1); setOpen(true);
          setNote(list.length ? '' : "No match yet. Keep typing, or just enter the full address.");
        })
        .catch(() => {
          if (n < shown.current) return;
          shown.current = n;
          setOptions([]);
          setNote("Suggestions aren't loading right now. Type the full address, that's fine.");
        })
        .finally(() => { if (n === sent.current) setLoading(false); });
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [value]);

  const choose = (i: number) => {
    const o = options[i];
    if (!o) return;
    picked.current = true;
    shown.current = ++sent.current; // drop any lookup still in flight
    setValue(o.full); setOpen(false); setOptions([]); setNote(''); setLoading(false);
    // tell the form something changed (new checkout request id)
    requestAnimationFrame(() => input.current?.dispatchEvent(new Event('input', { bubbles: true })));
  };

  const showList = open && options.length > 0;

  return (
    <div className="relative">
      <input
        ref={input}
        className={inputClass}
        name={name}
        value={value}
        onChange={e => { setValue(e.target.value); setOpen(true); }}
        onFocus={() => options.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={e => {
          if (!showList) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => (a + 1) % options.length); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => (a <= 0 ? options.length - 1 : a - 1)); }
          else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(active); }
          else if (e.key === 'Escape') setOpen(false);
        }}
        placeholder="Start typing your street or estate"
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        minLength={5}
        maxLength={480}
        required={required}
        disabled={disabled}
      />
      {loading && (
        <span className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 animate-spin rounded-full border-2 border-whip/25 border-t-whip" aria-hidden="true" />
      )}
      {note && !showList && value.trim().length >= MIN_CHARS && (
        <p className="mt-1.5 text-xs text-whip-dim" role="status">{note}</p>
      )}
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-[calc(100%+6px)] z-[140] overflow-hidden rounded-xl bg-whip text-clay shadow-[0_20px_40px_rgb(0_0_0/35%)]"
        >
          {options.map((o, i) => (
            <li
              key={o.full}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={e => { e.preventDefault(); choose(i); }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer gap-3 border-b border-line-light px-3.5 py-2.5 last:border-b-0 ${i === active ? 'bg-whip-3' : ''}`}
            >
              <svg className="mt-0.5 size-4 flex-none opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" />
              </svg>
              <span className="min-w-0">
                <b className="block truncate text-sm font-semibold">{o.title}</b>
                {o.detail && <span className="block truncate text-xs text-clay-soft">{o.detail}</span>}
              </span>
            </li>
          ))}
          <li role="presentation" className="bg-whip-2 px-3.5 py-1.5 text-right text-[10px] text-clay-soft">Suggestions © OpenStreetMap</li>
        </ul>
      )}
    </div>
  );
}
