import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CameraIcon, CaretLeftIcon, CaretRightIcon, CheckIcon, FilePdfIcon, MagnifyingGlassPlusIcon, PencilSimpleIcon, PlusIcon, ReceiptIcon, SpinnerGapIcon, UploadSimpleIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { apiClient } from "@/services";
import { toast } from "sonner";
import { prepareImageForUpload } from "@/services/image-upload-utils";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { BILL_ACCEPT, EXPENSE_CATEGORIES, MRP_STOCK, approvalBody, billError, billForm, claimsGst, editItem, fileProblem, isPdf, itemForm, itemsCheck, lineText, missingField, readError, rupees } from "@/lib/expenseBills";
import { BillStock } from "@/components/admin/BillStock";

const endpoint = "/api/admin/expense-bills";
export const shortDate = d => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** Photograph or upload bills, let the AI fill in the details, then approve them into the expense ledger. */
export default function ExpenseBills({ locationId, userId, onApproved, onManual }) {
  const qc = useQueryClient(), camera = useRef(null), files = useRef(null);
  const [uploading, setUploading] = useState(0), [stocking, setStocking] = useState(null);
  const key = ["expense-bills", userId, locationId];
  const bills = useQuery({
    queryKey: key,
    queryFn: async () => (await apiClient.get(endpoint, { params: { locationId } })).data,
    refetchInterval: q => q.state.data?.some(b => b.status === "READING") ? 2500 : false,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  async function choose(event) {
    const chosen = [...event.target.files];
    event.target.value = "";
    setUploading(n => n + chosen.length);
    if (chosen.length) window.scrollTo({ top: 0, behavior: "smooth" });
    for (const original of chosen) {
      try {
        const problem = fileProblem(original);
        if (problem) { toast.error(`${original.name}: ${problem}`); continue; }
        let file = original;
        if (!isPdf(original)) {
          try { file = await prepareImageForUpload(original); }
          catch { toast.error(`${original.name}: this photo couldn't be opened. Use a JPG or PNG.`); continue; }
        }
        const body = new FormData();
        body.append("file", file, file.name);
        await apiClient.post(endpoint, body, { params: { locationId } });
        await refresh();
      } catch (e) {
        toast.error(`${original.name}: ${billError(e, "Upload failed. Please try again.")}`);
      } finally { setUploading(n => n - 1); }
    }
  }

  const open = bills.data || [];
  const reading = open.filter(b => b.status === "READING").length, waiting = open.filter(b => b.status !== "READING");
  const bill = n => `${n} ${n === 1 ? "bill" : "bills"}`;
  return <>
    <div className="kh-dock">
      <button type="button" className="kh-scan" onClick={() => camera.current.click()}><CameraIcon weight="fill" /> Scan a bill</button>
      <button type="button" onClick={() => files.current.click()}><UploadSimpleIcon weight="bold" /> Upload</button>
      <button type="button" aria-label="Type an expense" onClick={onManual}><PencilSimpleIcon weight="bold" /> Type</button>
      <input ref={camera} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" aria-label="Take a photo of a bill" onChange={choose} />
      <input ref={files} type="file" accept={BILL_ACCEPT} multiple className="hidden" aria-label="Upload bills" onChange={choose} />
    </div>
    {(uploading > 0 || reading > 0) && <p role="status" className="kh-status"><SpinnerGapIcon className="animate-spin" />{uploading > 0 ? `Uploading ${bill(uploading)}…` : `Reading ${bill(reading)}. You can leave this page.`}</p>}
    {bills.isError && <div role="alert" className="kh-error">Unable to load bills waiting for you. <button type="button" className="kh-link" onClick={() => bills.refetch()}>Try again</button></div>}
    {waiting.length > 0 && <section className="kh-review" data-testid="expense-bills">
      <h2 className="kh-h">{bill(waiting.length)} to check</h2>
      {waiting.map(b => <BillCard key={`${b.id}-${b.status}`} bill={b} locationId={locationId} refresh={refresh} onApproved={onApproved} onStock={setStocking} />)}
    </section>}
    {stocking && <BillStock bill={stocking} locationId={locationId} onClose={() => setStocking(null)} />}
  </>;
}

function BillCard({ bill, locationId, refresh, onApproved, onStock }) {
  const failed = bill.status === "FAILED";
  const [form, setForm] = useState(() => billForm(bill));
  const [editing, setEditing] = useState(() => !failed && missingField(billForm(bill), today()) != null);
  const [discarding, setDiscarding] = useState(false), [viewing, setViewing] = useState(false), [showAll, setShowAll] = useState(false), [error, setError] = useState(null);
  const act = useMutation({
    mutationFn: ({ path, body }) => apiClient.post(`${endpoint}/${bill.id}/${path}`, body, { params: { locationId } }),
    onSuccess: (_, { path }) => {
      if (path === "approve") {
        onApproved({ amount: form.amount, date: form.billDate });
        if (stock) onStock({ id: bill.id, items: form.items, amount: form.amount, tax: form.tax, credit });
      }
      return refresh();
    },
    onError: e => { setError(billError(e, "That didn't work. Please try again.")); if ([404, 409].includes(e.response?.status)) refresh(); },
  });
  const stock = form.category === MRP_STOCK;
  const buyer = useQuery({ queryKey: ["expense-bill-buyer", locationId], enabled: stock, queryFn: async () => (await apiClient.get(`${endpoint}/buyer`, { params: { locationId } })).data });
  const credit = claimsGst(form, bill, buyer.data);
  const run = (path, body) => { setError(null); act.mutate({ path, body }); };
  const missing = missingField(form, today()), check = itemsCheck(form, bill.taxAmount);
  const set = name => e => setForm(f => ({ ...f, [name]: e.target.value }));
  const unread = failed && !editing, long = form.items.length > 7;

  return <article className="kh-bill" data-testid="bill-card">
    <div className="kh-billtop">
      <BillThumb bill={bill} locationId={locationId} onOpen={() => setViewing(true)} />
      <div className="min-w-0 flex-1">
        {unread ? <><p className="kh-name">{readError(bill.readError)}</p><p className="kh-sub break-words">{bill.fileName}</p></> : <>
          <p className="kh-name break-words">{form.vendorName || "Supplier not read"}</p>
          <p className="kh-figure">{form.amount ? rupees(form.amount) : "No total"}</p>
          <p className="kh-sub">{form.billDate ? shortDate(form.billDate) : "No date"}{form.category && `, ${stock ? EXPENSE_CATEGORIES[form.category] : EXPENSE_CATEGORIES[form.category].toLowerCase()}`}</p>
          {bill.taxAmount && <p className="kh-sub">Includes {rupees(bill.taxAmount)} tax</p>}
        </>}
      </div>
    </div>
    {bill.warnings.length > 0 && <ul className="kh-warn">{bill.warnings.map(w => <li key={w}><WarningIcon weight="fill" />{w}</li>)}</ul>}
    {!editing && form.items.length > 0 && <>
      <ItemList items={long && !showAll ? form.items.slice(0, 5) : form.items} />
      {long && <button type="button" className="kh-link" onClick={() => setShowAll(v => !v)}>{showAll ? "Show fewer" : `Show all ${form.items.length} items`}</button>}
    </>}
    {editing && <div className="kh-fields">
      <label className="kh-field">Total (₹)<input type="number" inputMode="decimal" min="0.01" step="0.01" value={form.amount} onChange={set("amount")} /></label>
      <label className="kh-field">Bill date<input type="date" max={today()} value={form.billDate} onChange={set("billDate")} /></label>
      <label className="kh-field kh-wide">Supplier<input maxLength={120} value={form.vendorName} onChange={set("vendorName")} /></label>
      <label className="kh-field">Category<select value={form.category} onChange={set("category")}><option value="" disabled>Choose…</option>{Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="kh-field">Bill number<input maxLength={60} value={form.billNumber} onChange={set("billNumber")} /></label>
      <label className="kh-field kh-wide">What was bought<input maxLength={160} value={form.summary} onChange={set("summary")} /></label>
      <ItemEditor items={form.items} onChange={items => setForm(f => ({ ...f, items }))} />
    </div>}
    {stock && !unread && <div className="kh-gst">
      <label className="kh-field">GST on this bill (₹)<input type="number" inputMode="decimal" min="0" step="0.01" placeholder="None" value={form.tax} onChange={set("tax")} /></label>
      {Number(form.tax) > 0 && <label className="kh-claim"><input type="checkbox" checked={credit} onChange={e => setForm(f => ({ ...f, gstCredit: e.target.checked }))} /><span><b>{buyer.data?.name || "Your"} GST number is on this bill</b>
        <small>{buyer.data?.gstin ? `It must show ${buyer.data.gstin}.` : "Add your GST number in the app to check it."} {credit ? `${rupees(form.tax)} comes off the GST on MRP sales.` : "Without it, this GST can’t be claimed."}</small></span></label>}
    </div>}
    {check && (check.matches ? <p className="kh-ok"><CheckIcon weight="bold" /> Items match the total</p> : editing && <p className="kh-ok kh-off"><WarningIcon weight="fill" /> Items add up to {rupees(check.sum)}, not {rupees(form.amount)}</p>)}
    {error && <p role="alert" className="kh-error kh-gap">{error}</p>}
    {editing && missing && <p className="kh-note kh-gap">{missing}</p>}
    {discarding ? <><p className="kh-note kh-gap">Discard this bill? It won't be added to your expenses.</p><div className="kh-actions">
      <button type="button" className="kh-btn kh-danger flex-1" disabled={act.isPending} onClick={() => run("discard")}>Discard bill</button>
      <button type="button" className="kh-btn flex-1" onClick={() => setDiscarding(false)}>Keep it</button></div></>
      : <div className="kh-actions">
        {unread ? <>
          <button type="button" className="kh-btn kh-go" disabled={act.isPending} onClick={() => run("read-again")}>Read again</button>
          <button type="button" className="kh-btn" onClick={() => setEditing(true)}>Type it in</button>
        </> : <>
          <button type="button" className="kh-btn kh-go" disabled={act.isPending || missing != null} onClick={() => run("approve", approvalBody(form, credit))}><CheckIcon weight="bold" /> {act.isPending ? "Saving…" : "Approve"}</button>
          {!editing && <button type="button" className="kh-btn" onClick={() => setEditing(true)}>Edit</button>}
        </>}
        <button type="button" className="kh-btn kh-quiet" disabled={act.isPending} onClick={() => setDiscarding(true)}>Discard</button>
      </div>}
    {viewing && <BillViewer bill={bill} locationId={locationId} onClose={() => setViewing(false)} />}
  </article>;
}

export function ItemList({ items, onSelect }) {
  return <ul className="kh-lines">{items.map((i, n) => {
    const line = <><span className="kh-main"><span className="kh-name">{i.name}</span>{lineText(i) && <span className="kh-sub">{lineText(i)}</span>}</span>
      <span className="kh-amount">{i.amount ? rupees(i.amount) : "No price"}</span></>;
    return <li key={n}>{onSelect ? <button type="button" className="kh-line" onClick={() => onSelect(i)}>{line}<CaretRightIcon weight="bold" /></button> : <span className="kh-line">{line}</span>}</li>;
  })}</ul>;
}

function ItemEditor({ items, onChange }) {
  const change = (n, name) => e => onChange(items.map((i, k) => k === n ? editItem(i, name, e.target.value) : i));
  const number = (i, n, name, label) => <label className="kh-field">{label}<input type="number" inputMode="decimal" min="0" step="any" value={i[name]} onChange={change(n, name)} /></label>;
  return <fieldset className="kh-wide min-w-0"><legend className="kh-h">Items</legend>
    {items.map((i, n) => <div key={n} className="kh-item">
      <div className="kh-itemhead"><input aria-label={`Item ${n + 1} name`} placeholder="Item name" maxLength={120} value={i.name} onChange={change(n, "name")} />
        <button type="button" aria-label={`Remove ${i.name || "item"}`} onClick={() => onChange(items.filter((_, k) => k !== n))}><XIcon /></button></div>
      <div className="kh-itemgrid">{number(i, n, "quantity", "Qty")}
        <label className="kh-field">Unit<input maxLength={20} autoCapitalize="none" value={i.unit} onChange={change(n, "unit")} /></label>
        {number(i, n, "rate", "Rate ₹")}{number(i, n, "amount", "Amount ₹")}</div>
    </div>)}
    {items.length < 100 && <button type="button" className="kh-link" onClick={() => onChange([...items, itemForm()])}><PlusIcon weight="bold" className="mr-1 inline size-4" />Add item</button>}
  </fieldset>;
}

/** Bills are private, so pictures are fetched with the user's sign-in instead of a public link. */
function useBillImage(id, locationId, page) {
  return useQuery({
    queryKey: ["expense-bill-image", id, locationId, page],
    queryFn: async () => {
      const { data } = await apiClient.get(`${endpoint}/${id}/file`, { params: { locationId, page }, responseType: "blob" });
      return new Promise((resolve, reject) => {
        const file = new FileReader();
        file.onload = () => resolve(file.result);
        file.onerror = () => reject(file.error);
        file.readAsDataURL(data);
      });
    },
    staleTime: Infinity, gcTime: 60_000, retry: 1,
  });
}
function BillImage({ bill, locationId, page = 0, className }) {
  const { data: url, isError } = useBillImage(bill.id, locationId, page);
  if (isError) return <span className="kh-sub flex h-full min-h-20 w-full flex-col items-center justify-center gap-1 p-2 text-center">{bill.contentType === "application/pdf" ? <FilePdfIcon className="size-6" /> : <ReceiptIcon className="size-6" />}No preview</span>;
  return url ? <img src={url} alt="Bill" className={className} /> : <span className="flex h-full min-h-20 w-full items-center justify-center"><SpinnerGapIcon className="size-5 animate-spin" /></span>;
}
export function BillThumb({ bill, locationId, onOpen }) {
  return <button type="button" className="kh-thumb" aria-label="View bill" onClick={onOpen}><BillImage bill={bill} locationId={locationId} /><i aria-hidden="true"><MagnifyingGlassPlusIcon weight="bold" /></i></button>;
}

export function BillViewer({ bill, locationId, onClose }) {
  const [page, setPage] = useState(0), [zoom, setZoom] = useState(false);
  const pages = bill.pages || 1;
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="kh kh-sheet sm:max-w-3xl">
      <DialogTitle className="kh-title">{bill.vendorName || bill.fileName || "Bill"}</DialogTitle>
      <button type="button" className="min-h-0 flex-1 overflow-auto rounded-lg border-0 bg-transparent p-0 text-left" aria-label={zoom ? "Zoom out" : "Zoom in"} onClick={() => setZoom(z => !z)}>
        <BillImage key={page} bill={bill} locationId={locationId} page={page} className={zoom ? "w-[220%] max-w-none" : "w-full"} />
      </button>
      <div className="kh-note flex min-h-11 items-center justify-between gap-2"><span>Tap the bill to zoom</span>
        {pages > 1 && <span className="flex items-center gap-2"><button type="button" className="kh-btn" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(p => p - 1)}><CaretLeftIcon /></button>{page + 1} of {pages}<button type="button" className="kh-btn" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)}><CaretRightIcon /></button></span>}
      </div>
    </DialogContent>
  </Dialog>;
}
