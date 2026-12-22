import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CameraIcon, CaretLeftIcon, CaretRightIcon, CheckIcon, FilePdfIcon, PencilSimpleIcon, PlusIcon, ReceiptIcon, SparkleIcon, SpinnerGapIcon, UploadSimpleIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { apiClient } from "@/services";
import { prepareImageForUpload } from "@/services/image-upload-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { BILL_ACCEPT, EXPENSE_CATEGORIES, approvalBody, billError, billForm, editItem, fileProblem, isPdf, itemForm, itemsCheck, missingField, quantityText, readError } from "@/lib/expenseBills";

const endpoint = "/api/admin/expense-bills";
export const money = n => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(n || 0));
export const shortDate = d => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** Photograph or upload bills, let the AI fill in the details, then approve them into the expense ledger. */
export default function ExpenseBills({ locationId, userId, onApproved, onManual }) {
  const qc = useQueryClient(), camera = useRef(null), files = useRef(null);
  const [uploading, setUploading] = useState(0);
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
  const reading = open.filter(b => b.status === "READING"), waiting = open.filter(b => b.status !== "READING");
  return <section className="space-y-3" data-testid="expense-bills">
    <div className="rounded-xl border bg-white p-4">
      <h2 className="flex items-center gap-2 font-semibold"><SparkleIcon weight="fill" className="size-4 text-primary" /> Add a bill</h2>
      <p className="mt-0.5 text-sm text-stone-600">AI reads the details. You just check and approve.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button className="h-12" onClick={() => camera.current.click()}><CameraIcon weight="bold" /> Take photo</Button>
        <Button className="h-12" variant="outline" onClick={() => files.current.click()}><UploadSimpleIcon weight="bold" /> Upload files</Button>
      </div>
      <button type="button" className="mt-1 min-h-10 w-full text-sm font-medium text-stone-700 underline underline-offset-2" onClick={onManual}>No bill? Type an expense</button>
      <input ref={camera} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" aria-label="Take a photo of a bill" onChange={choose} />
      <input ref={files} type="file" accept={BILL_ACCEPT} multiple className="hidden" aria-label="Upload bills" onChange={choose} />
      {(uploading > 0 || reading.length > 0) && <p role="status" className="mt-3 flex items-center gap-2 rounded-lg bg-stone-50 p-2.5 text-sm text-stone-700">
        <SpinnerGapIcon className="size-4 shrink-0 animate-spin text-primary" />
        <span className="min-w-0 flex-1">{uploading > 0 ? `Uploading ${uploading} ${uploading === 1 ? "bill" : "bills"}…` : `Reading ${reading.length} ${reading.length === 1 ? "bill" : "bills"}… You can leave this page.`}</span>
      </p>}
    </div>
    {bills.isError && <div role="alert" className="rounded-xl border bg-white p-4 text-sm text-red-700">Unable to load bills. <Button variant="outline" onClick={() => bills.refetch()}>Retry</Button></div>}
    {waiting.length > 0 && <>
      <h2 className="px-1 font-semibold">To review ({waiting.length})</h2>
      {waiting.map(b => <BillCard key={`${b.id}-${b.status}`} bill={b} locationId={locationId} refresh={refresh} onApproved={onApproved} />)}
    </>}
  </section>;
}

function BillCard({ bill, locationId, refresh, onApproved }) {
  const failed = bill.status === "FAILED";
  const [form, setForm] = useState(() => billForm(bill));
  const [editing, setEditing] = useState(() => !failed && missingField(billForm(bill), today()) != null);
  const [discarding, setDiscarding] = useState(false), [viewing, setViewing] = useState(false), [showAll, setShowAll] = useState(false), [error, setError] = useState(null);
  const params = { params: { locationId } };
  const act = useMutation({
    mutationFn: ({ path, body }) => apiClient.post(`${endpoint}/${bill.id}/${path}`, body, params),
    onSuccess: (_, { path }) => {
      if (path === "approve") onApproved({ amount: form.amount, date: form.billDate });
      return refresh();
    },
    onError: e => { setError(billError(e, "That didn't work. Please try again.")); if ([404, 409].includes(e.response?.status)) refresh(); },
  });
  const run = (path, body) => { setError(null); act.mutate({ path, body }); };
  const missing = missingField(form, today()), check = itemsCheck(form, bill.taxAmount);
  const set = name => e => setForm(f => ({ ...f, [name]: e.target.value }));
  const field = "flex min-w-0 flex-col gap-1 text-xs font-medium text-stone-700";

  return <article className="rounded-xl border bg-white p-3" data-testid="bill-card">
    <div className="flex gap-3">
      <button type="button" onClick={() => setViewing(true)} aria-label={`View ${bill.fileName}`} className="relative h-24 w-20 shrink-0 overflow-hidden rounded-lg border bg-stone-50">
        <BillImage bill={bill} locationId={locationId} className="h-full w-full object-cover object-top" />
        <span className="absolute inset-x-0 bottom-0 bg-black/60 py-0.5 text-[11px] font-medium text-white">View</span>
      </button>
      <div className="min-w-0 flex-1">
        {failed && !editing ? <><p className="font-semibold">{readError(bill.readError)}</p><p className="mt-1 break-words text-xs text-stone-600">{bill.fileName}</p></> : <>
          <p className="break-words text-sm font-semibold">{form.vendorName || "Supplier not read"}</p>
          <p className="text-2xl font-bold tabular-nums">{form.amount ? money(form.amount) : "—"}</p>
          <p className="text-xs text-stone-600">{form.billDate ? shortDate(form.billDate) : "No date"} · {EXPENSE_CATEGORIES[form.category] || "No category"}{bill.taxAmount ? ` · Tax ${money(bill.taxAmount)}` : ""}</p>
          {form.summary && <p className="mt-0.5 break-words text-xs text-stone-600">{form.summary}</p>}
        </>}
      </div>
    </div>
    {bill.warnings.length > 0 && <ul className="mt-3 space-y-1 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">
      {bill.warnings.map(w => <li key={w} className="flex gap-1.5"><WarningIcon weight="fill" className="mt-0.5 size-3.5 shrink-0" />{w}</li>)}
    </ul>}
    {!editing && form.items.length > 0 && <div className="mt-3 rounded-lg bg-stone-50 px-2.5 py-1"><ItemList items={showAll || form.items.length < 8 ? form.items : form.items.slice(0, 5)} />
      {form.items.length > 7 && <button type="button" className="min-h-9 w-full text-xs font-semibold text-primary" onClick={() => setShowAll(v => !v)}>{showAll ? "Show less" : `Show all ${form.items.length} items`}</button>}
    </div>}
    {editing && <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3">
      <label className={field}>Total (₹)<Input type="number" inputMode="decimal" min="0.01" step="0.01" value={form.amount} onChange={set("amount")} /></label>
      <label className={field}>Bill date<Input type="date" max={today()} value={form.billDate} onChange={set("billDate")} /></label>
      <label className={field}>Supplier<Input maxLength={120} value={form.vendorName} onChange={set("vendorName")} /></label>
      <label className={field}>Category<select className="h-9 rounded-md border bg-white px-2 text-sm" value={form.category} onChange={set("category")}><option value="" disabled>Choose…</option>{Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className={field}>What was bought<Input maxLength={160} value={form.summary} onChange={set("summary")} /></label>
      <label className={field}>Bill number<Input maxLength={60} value={form.billNumber} onChange={set("billNumber")} /></label>
    </div>}
    {editing && <ItemEditor items={form.items} onChange={items => setForm(f => ({ ...f, items }))} />}
    {check && (editing || check.matches) && <p className={`mt-2 flex items-center gap-1.5 text-xs ${check.matches ? "text-green-800" : "text-amber-900"}`}>{check.matches ? <><CheckIcon weight="bold" className="size-3.5" /> Items match the total</> : <><WarningIcon weight="fill" className="size-3.5" /> Items add up to {money(check.sum)}, not {money(form.amount)}</>}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {editing && missing && <p className="mt-3 text-xs text-stone-600">{missing}</p>}
    {discarding ? <div className="mt-3 flex flex-wrap items-center gap-2"><p className="w-full text-sm">Discard this bill? It won't be added to expenses.</p>
      <Button className="h-10 flex-1" variant="destructive" disabled={act.isPending} onClick={() => run("discard")}>Discard</Button>
      <Button className="h-10 flex-1" variant="outline" onClick={() => setDiscarding(false)}>Keep</Button></div>
      : <div className="mt-3 flex gap-2">
        {failed && !editing ? <>
          <Button className="h-10 flex-1" disabled={act.isPending} onClick={() => run("read-again")}>Read again</Button>
          <Button className="h-10 flex-1" variant="outline" onClick={() => setEditing(true)}>Type it in</Button>
        </> : <>
          <Button className="h-10 flex-1" disabled={act.isPending || missing != null} onClick={() => run("approve", approvalBody(form))}><CheckIcon weight="bold" /> {act.isPending ? "Saving…" : "Approve"}</Button>
          {!editing && <Button className="h-10" variant="outline" onClick={() => setEditing(true)}><PencilSimpleIcon /> Edit</Button>}
        </>}
        <Button className="h-10 text-stone-600" variant="ghost" disabled={act.isPending} onClick={() => setDiscarding(true)}>Discard</Button>
      </div>}
    {viewing && <BillViewer bill={bill} locationId={locationId} onClose={() => setViewing(false)} />}
  </article>;
}

export function ItemList({ items, onSelect }) {
  return <ul className="divide-y divide-stone-200">{items.map((i, n) => {
    const line = <><span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{i.name}</span>
      {(i.quantity || i.rate) ? <span className="block text-xs text-stone-600">{i.quantity ? quantityText(i.quantity, i.unit) : ""}{i.quantity && i.rate ? " × " : ""}{i.rate ? money(i.rate) : ""}</span> : null}</span>
      <span className="shrink-0 text-sm font-medium tabular-nums">{i.amount ? money(i.amount) : "—"}</span></>;
    return <li key={n}>{onSelect ? <button type="button" className="flex w-full items-center gap-3 py-2 text-left" onClick={() => onSelect(i)}>{line}<CaretRightIcon className="size-3.5 shrink-0 text-stone-400" /></button> : <span className="flex items-center gap-3 py-2">{line}</span>}</li>;
  })}</ul>;
}

function ItemEditor({ items, onChange }) {
  const change = (n, name) => e => onChange(items.map((i, k) => k === n ? editItem(i, name, e.target.value) : i));
  const number = (i, n, name, label) => <label className="min-w-0 text-[11px] text-stone-600">{label}<Input type="number" inputMode="decimal" min="0" step="any" className="px-2" value={i[name]} onChange={change(n, name)} /></label>;
  return <fieldset className="mt-3 border-t pt-3"><legend className="sr-only">Items</legend>
    <p className="text-sm font-semibold">Items</p>
    {items.map((i, n) => <div key={n} className="mt-2 rounded-lg bg-stone-50 p-2">
      <div className="flex gap-1.5"><Input aria-label={`Item ${n + 1} name`} placeholder="Item name" maxLength={120} value={i.name} onChange={change(n, "name")} />
        <Button size="icon" variant="ghost" aria-label={`Remove ${i.name || "item"}`} onClick={() => onChange(items.filter((_, k) => k !== n))}><XIcon /></Button></div>
      <div className="mt-1.5 grid gap-1.5" style={{ gridTemplateColumns: "1fr 1fr 1.2fr 1.3fr" }}>{number(i, n, "quantity", "Qty")}
        <label className="min-w-0 text-[11px] text-stone-600">Unit<Input className="px-2" maxLength={20} autoCapitalize="none" value={i.unit} onChange={change(n, "unit")} /></label>
        {number(i, n, "rate", "Rate ₹")}{number(i, n, "amount", "Amount ₹")}</div>
    </div>)}
    {items.length < 100 && <Button className="mt-2 h-10 w-full" variant="outline" onClick={() => onChange([...items, itemForm()])}><PlusIcon weight="bold" /> Add item</Button>}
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
export function BillImage({ bill, locationId, page = 0, className }) {
  const { data: url, isError } = useBillImage(bill.id, locationId, page);
  if (isError) return <span className="flex h-full min-h-20 w-full flex-col items-center justify-center gap-1 p-2 text-center text-[11px] text-stone-600">{bill.contentType === "application/pdf" ? <FilePdfIcon className="size-6" /> : <ReceiptIcon className="size-6" />}No preview</span>;
  return url ? <img src={url} alt="Bill" className={className} /> : <span className="flex h-full min-h-20 w-full items-center justify-center"><SpinnerGapIcon className="size-5 animate-spin text-stone-400" /></span>;
}

/** bill needs only id; pages is known for bills still being reviewed. */
export function BillViewer({ bill, locationId, onClose }) {
  const [page, setPage] = useState(0), [zoom, setZoom] = useState(false);
  const pages = bill.pages || 1;
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="flex max-h-[92dvh] w-[calc(100%-1rem)] max-w-3xl flex-col gap-2 p-3 sm:max-w-3xl">
      <DialogTitle className="truncate pr-8 text-sm">{bill.fileName || "Bill"}</DialogTitle>
      <button type="button" className="min-h-0 flex-1 overflow-auto rounded-lg bg-stone-100 text-left" aria-label={zoom ? "Zoom out" : "Zoom in"} onClick={() => setZoom(z => !z)}>
        <BillImage key={page} bill={bill} locationId={locationId} page={page} className={zoom ? "w-[220%] max-w-none" : "w-full"} />
      </button>
      <div className="flex items-center justify-between gap-2 text-xs text-stone-600"><span>Tap the bill to zoom</span>
        {pages > 1 && <span className="flex items-center gap-1"><Button size="icon" variant="outline" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(p => p - 1)}><CaretLeftIcon /></Button>{page + 1} of {pages}<Button size="icon" variant="outline" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)}><CaretRightIcon /></Button></span>}
      </div>
    </DialogContent>
  </Dialog>;
}
