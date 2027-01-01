import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { BUNDLES, FLAVOURS, priceNaira } from '../../data/site';
import { DatePicker, Select } from '../checkout/Pickers';
import {
  CHANNEL_LABEL, fileSize, LOGGABLE, lagosToday, toBase64, type AdminOrder, type Attachment, type Channel, type NewSale,
} from './adminApi';

const MENU = [
  ...FLAVOURS.map(f => ({ id: f.id, name: f.name, price: priceNaira(f), image: f.image, tint: f.tint })),
  ...BUNDLES.map(b => ({ id: b.id, name: `${b.name} (${b.cans} cans)`, price: b.priceNaira, image: b.image, tint: '#f6a21a' })),
];
const priceOf = (id: string) => MENU.find(m => m.id === id)?.price ?? 0;
const ngn = (n: number) => '₦' + n.toLocaleString('en-NG');

const MAX_FILES = 5;
const MAX_FILE = 5 * 1024 * 1024;
const FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

const field = 'block [&>span]:mb-1.5 [&>span]:block [&>span]:text-[13px] [&>span]:text-whip-dim';
const input =
  'w-full rounded-xl bg-whip/10 px-[15px] py-[13px] text-[15px] text-whip shadow-[inset_0_0_0_1px_var(--line-dark)] ' +
  'transition placeholder:text-whip/40 focus:bg-whip/15 focus:shadow-[inset_0_0_0_2px_var(--whip)] focus:outline-none';
const heading = 'mb-3 font-sans text-[12px] font-semibold tracking-[.12em] text-whip-dim uppercase';

interface Line { key: number; id: string; qty: number }

const lagosDay = (iso: string) => new Date(Date.parse(iso) + 3600_000).toISOString().slice(0, 10);

/** Dark side panel for logging a sale made outside the website, or correcting one (`initial`). */
export function SaleForm({ onClose, onSaved, save, initial }: {
  onClose: () => void;
  onSaved: (order: AdminOrder) => void;
  save: (sale: NewSale) => Promise<AdminOrder>;
  initial?: AdminOrder;
}) {
  const today = lagosToday();
  const editing = !!initial;
  const startLines = initial?.items.map((i, k) => ({ key: k + 1, id: i.id, qty: i.quantity })) ?? [{ key: 1, id: '', qty: 1 }];
  const startMenuTotal = startLines.reduce((n, l) => n + priceOf(l.id) * l.qty, 0);
  const [channel, setChannel] = useState<Exclude<Channel, 'website'> | ''>(
    initial && initial.channel !== 'website' ? initial.channel : '');
  const [saleDate, setSaleDate] = useState(initial ? lagosDay(initial.created_at) : today);
  const [lines, setLines] = useState<Line[]>(startLines);
  const [customTotal, setCustomTotal] = useState<string | null>(
    initial && initial.amount / 100 !== startMenuTotal ? (initial.amount / 100).toLocaleString('en-NG') : null);
  const [deliveryDate, setDeliveryDate] = useState(initial?.delivery_date ?? '');
  const [kept, setKept] = useState<Attachment[]>(initial?.attachments ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [touched, setTouched] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const nextKey = useRef(startLines.length + 1);
  const room = MAX_FILES - kept.length;

  const menuTotal = lines.reduce((n, l) => n + priceOf(l.id) * l.qty, 0);
  const total = customTotal === null ? menuTotal : Number(customTotal.replace(/[^\d]/g, '') || 0);
  const dirty = touched || files.length > 0;

  const close = () => {
    if (busy) return;
    if (!dirty || window.confirm(editing ? 'Discard your changes?' : 'Discard this sale? Nothing has been saved.')) onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    panel.current?.focus();
    // pickers inside handle their own Escape (and mark it handled); otherwise Escape closes the panel
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) closeRef.current(); };
    document.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, []);

  const setLine = (key: number, patch: Partial<Line>) => setLines(ls => ls.map(l => (l.key === key ? { ...l, ...patch } : l)));
  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const picked = [...list];
    const bad = picked.find(f => !FILE_TYPES.includes(f.type));
    const big = picked.find(f => f.size > MAX_FILE);
    if (bad) return setError(`${bad.name} isn’t a PDF or image (JPG, PNG, WebP).`);
    if (big) return setError(`${big.name} is over 5 MB.`);
    const next = [...files, ...picked].slice(0, room);
    if (files.length + picked.length > room) setError(`Only ${MAX_FILES} files per sale; extra ones were left out.`);
    else setError('');
    setFiles(next);
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const items = lines.filter(l => l.id).map(l => ({ id: l.id, quantity: l.qty }));
    if (!channel) return setError('Choose where the sale came from.');
    if (!items.length) return setError('Add at least one product.');
    if (!Number.isInteger(total) || total < 0) return setError('Enter the total in naira.');
    setBusy(true); setError('');
    try {
      const attachments = await Promise.all(files.map(async f => ({ name: f.name, data: await toBase64(f) })));
      const order = await save({
        channel, sale_date: saleDate, items, total_naira: total,
        customer_name: String(data.get('customer_name') ?? ''), customer_phone: String(data.get('customer_phone') ?? ''),
        address: String(data.get('address') ?? ''), delivery_date: deliveryDate || null,
        notes: String(data.get('notes') ?? ''), attachments,
        ...(editing ? { keep_attachments: kept.map(a => a.id) } : {}),
      });
      onSaved(order);
    } catch (err) {
      setError((err as Error).message || 'Could not save the sale.');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-clay/50 backdrop-blur-[2px]" onClick={close} aria-hidden="true" />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="sale-title"
        className="absolute inset-y-0 right-0 flex w-full max-w-[520px] flex-col bg-clay text-whip shadow-[-30px_0_60px_rgb(0_0_0/35%)] outline-none">
        <header className="flex items-center gap-3 px-5 pt-5 pb-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 id="sale-title" className="text-[26px] leading-tight">{editing ? 'Edit sale' : 'Log a sale'}</h2>
            <p className="mt-0.5 text-[13px] text-whip-dim">{editing ? 'Fix anything that was entered wrong.' : 'In person, WhatsApp, Instagram, Chowdeck or anywhere else.'}</p>
          </div>
          <button type="button" onClick={close} aria-label="Close"
            className="grid size-10 flex-none place-items-center rounded-full text-whip-dim transition hover:bg-whip/10 hover:text-whip">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="size-5" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate
          onInput={() => setTouched(true)} onClick={e => { if ((e.target as HTMLElement).closest('button[type=button]')) setTouched(true); }}>
          <div className="flex-1 space-y-7 overflow-y-auto px-5 pt-2 pb-8 sm:px-6">
            <Select className={field} label="Where did it sell?" name="channel" placeholder="Choose a channel"
              value={channel} onChange={v => { setChannel(v as Exclude<Channel, 'website'>); setError(''); }}
              options={LOGGABLE.map(c => ({ value: c, label: CHANNEL_LABEL[c] }))} />

            <DatePicker className={field} label="Date of sale" name="sale_date" min="2024-01-01" max={today} defaultValue={saleDate}
              legend={null} onChange={setSaleDate} />

            <section>
              <h3 className={heading}>What sold</h3>
              <ul className="space-y-2.5">
                {lines.map((l, i) => (
                  <li key={l.key} className="flex items-end gap-2">
                    <Select className={`${field} min-w-0 flex-1 [&>span]:sr-only`} label={`Product ${i + 1}`} name={`product_${l.key}`}
                      placeholder="Choose a product" value={l.id} onChange={v => { setLine(l.key, { id: v }); setError(''); }}
                      options={MENU.map(m => ({ value: m.id, label: m.name, hint: ngn(m.price) }))} />
                    <div className="flex h-[50px] flex-none items-center rounded-xl bg-whip/10 shadow-[inset_0_0_0_1px_var(--line-dark)]">
                      <button type="button" aria-label="One less" disabled={l.qty <= 1} onClick={() => setLine(l.key, { qty: l.qty - 1 })}
                        className="grid h-full w-9 place-items-center text-lg disabled:opacity-30">−</button>
                      <input aria-label={`Quantity of product ${i + 1}`} inputMode="numeric" value={l.qty}
                        onChange={e => setLine(l.key, { qty: Math.min(9999, Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1)) })}
                        className="w-9 bg-transparent text-center text-[15px] tabular-nums focus:outline-none" />
                      <button type="button" aria-label="One more" onClick={() => setLine(l.key, { qty: Math.min(9999, l.qty + 1) })}
                        className="grid h-full w-9 place-items-center text-lg">+</button>
                    </div>
                    {lines.length > 1 && (
                      <button type="button" aria-label={`Remove product ${i + 1}`} onClick={() => setLines(ls => ls.filter(x => x.key !== l.key))}
                        className="grid size-[50px] flex-none place-items-center rounded-xl text-whip-dim transition hover:bg-whip/10 hover:text-whip">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="size-[18px]" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => setLines(ls => [...ls, { key: nextKey.current++, id: '', qty: 1 }])}
                className="mt-3 inline-flex items-center gap-2 rounded-full px-1 text-[14px] font-semibold text-sun hover:underline">
                <span aria-hidden="true" className="text-lg leading-none">+</span> Add another product
              </button>
            </section>

            <section className="rounded-2xl bg-whip/[.06] p-4 shadow-[inset_0_0_0_1px_var(--line-dark)]">
              <label className={field}>
                <span>Total paid</span>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[18px] text-whip-dim" aria-hidden="true">₦</span>
                  <input className={`${input} pl-9 text-[20px] font-semibold tabular-nums`} inputMode="numeric" name="total"
                    value={customTotal ?? (menuTotal ? menuTotal.toLocaleString('en-NG') : '')} placeholder="0"
                    onChange={e => { const d = e.target.value.replace(/[^\d]/g, ''); setCustomTotal(d ? Number(d).toLocaleString('en-NG') : ''); }} />
                </div>
              </label>
              <p className="mt-2 text-[12px] text-whip-dim">
                {customTotal !== null && total !== menuTotal
                  ? <>Menu price is {ngn(menuTotal)}. <button type="button" className="underline underline-offset-2 hover:text-whip" onClick={() => setCustomTotal(null)}>Use menu price</button></>
                  : 'Filled in from menu prices. Change it if you gave a discount or charged delivery.'}
              </p>
            </section>

            <section>
              <h3 className={heading}>Customer <span className="font-normal tracking-normal normal-case">(optional)</span></h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={field}><span>Name</span><input className={input} name="customer_name" maxLength={120} autoComplete="off" defaultValue={initial?.customer.name} /></label>
                <label className={field}><span>Phone</span><input className={input} name="customer_phone" maxLength={40} inputMode="tel" autoComplete="off" defaultValue={initial?.customer.phone} /></label>
              </div>
            </section>

            <section>
              <h3 className={heading}>Delivery <span className="font-normal tracking-normal normal-case">(optional)</span></h3>
              <div className="space-y-3">
                <DatePicker className={field} label="Delivery date" name="delivery_date" min="2024-01-01" max={addDays(today, 366)} defaultValue={deliveryDate}
                  start={today} legend={null} clearable placeholder="No delivery date" onChange={setDeliveryDate} />
                {deliveryDate > today && <p className="-mt-1 text-[12px] text-whip-dim">It will wait under New until it’s delivered.</p>}
                <label className={field}><span>Address</span><input className={input} name="address" maxLength={300} autoComplete="off" defaultValue={initial?.address} /></label>
              </div>
            </section>

            <label className={field}>
              <span>Notes <span className="text-whip/40">(optional)</span></span>
              <textarea className={`${input} min-h-[84px] resize-y`} name="notes" maxLength={1000} placeholder="e.g. paid by transfer, gift wrap, sold at the pop-up" defaultValue={initial?.notes} />
            </label>

            <section>
              <h3 className={heading}>Receipt or invoice <span className="font-normal tracking-normal normal-case">(optional)</span></h3>
              {kept.length > 0 && (
                <ul className="mb-2 space-y-2">
                  {kept.map(a => (
                    <li key={a.id} className="flex items-center gap-3 rounded-xl bg-whip/[.06] px-3.5 py-2.5 shadow-[inset_0_0_0_1px_var(--line-dark)]">
                      <FileBadge type={a.type} />
                      <span className="min-w-0 flex-1"><span className="block truncate text-[14px]">{a.name}</span><span className="text-[12px] text-whip-dim">{fileSize(a.size)} · saved</span></span>
                      <button type="button" aria-label={`Remove ${a.name}`} onClick={() => setKept(ks => ks.filter(k => k.id !== a.id))}
                        className="grid size-8 place-items-center rounded-full text-whip-dim hover:bg-whip/10 hover:text-whip">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="size-4" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {files.length > 0 && (
                <ul className="mb-2.5 space-y-2">
                  {files.map((f, i) => (
                    <li key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-xl bg-whip/[.06] px-3.5 py-2.5 shadow-[inset_0_0_0_1px_var(--line-dark)]">
                      <FileBadge type={f.type} />
                      <span className="min-w-0 flex-1"><span className="block truncate text-[14px]">{f.name}</span><span className="text-[12px] text-whip-dim">{fileSize(f.size)}</span></span>
                      <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(fs => fs.filter((_, j) => j !== i))}
                        className="grid size-8 place-items-center rounded-full text-whip-dim hover:bg-whip/10 hover:text-whip">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="size-4" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {files.length < room && (
                <button type="button" onClick={() => fileInput.current?.click()}
                  onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}
                  className={`flex w-full flex-col items-center gap-1 rounded-2xl border border-dashed px-4 py-5 text-center transition ${dragging ? 'border-sun bg-whip/10' : 'border-whip/25 hover:bg-whip/[.06]'}`}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="mb-1 size-6 text-whip-dim" aria-hidden="true">
                    <path d="M12 16V4M7 9l5-5 5 5M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
                  </svg>
                  <span className="text-[14px] font-semibold">Add a file</span>
                  <span className="text-[12px] text-whip-dim">PDF or photo, up to 5 MB each</span>
                </button>
              )}
              <input ref={fileInput} type="file" multiple accept=".pdf,application/pdf,image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1}
                onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />
            </section>
          </div>

          <footer className="border-t border-line-dark px-5 py-4 sm:px-6">
            {error && <p role="alert" className="mb-3 rounded-xl bg-[#e5484d]/15 px-4 py-2.5 text-sm text-[#ffb4b4]">{error}</p>}
            <button type="submit" disabled={busy}
              className="btn btn-lg w-full [--bg:var(--whip)] [--fg:var(--clay)] [--hover-bg:var(--color-sun)] disabled:opacity-60">
              {busy ? 'Saving…' : editing ? 'Save changes' : `Log sale${total ? ` · ${ngn(total)}` : ''}`}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
}

export function FileBadge({ type, light = false }: { type: string; light?: boolean }) {
  const pdf = type === 'application/pdf';
  return (
    <span className={`grid size-9 flex-none place-items-center rounded-lg text-[10px] font-bold tracking-wide ${pdf ? 'bg-[#e5484d] text-white' : light ? 'bg-clay/8 text-clay' : 'bg-whip/15 text-whip'}`} aria-hidden="true">
      {pdf ? 'PDF' : 'IMG'}
    </span>
  );
}
