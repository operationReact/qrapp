import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CameraIcon, CaretLeftIcon, CaretRightIcon, CheckIcon, FilePdfIcon, PencilSimpleIcon, ReceiptIcon, SparkleIcon, SpinnerGapIcon, UploadSimpleIcon, WarningIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { apiClient } from "@/services";
import { prepareImageForUpload } from "@/services/image-upload-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { BILL_ACCEPT, EXPENSE_CATEGORIES, approvalBody, billError, billForm, fileProblem, isPdf, missingField, readError } from "@/lib/expenseBills";

const endpoint = "/api/admin/expense-bills";
const money = n => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(n || 0));
const shortDate = d => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** Photograph or upload bills, let the AI fill in the details, then approve them into the expense ledger. */
export default function ExpenseBills({ locationId, userId, onApproved }) {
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
  const [discarding, setDiscarding] = useState(false), [viewing, setViewing] = useState(false), [error, setError] = useState(null);
  const params = { params: { locationId } };
  const act = useMutation({
    mutationFn: ({ path, body }) => apiClient.post(`${endpoint}/${bill.id}/${path}`, body, params),
    onSuccess: (_, { path }) => {
      if (path === "approve") { toast.success(`${money(form.amount)} added to expenses`); onApproved(); }
      return refresh();
    },
    onError: e => { setError(billError(e, "That didn't work. Please try again.")); if ([404, 409].includes(e.response?.status)) refresh(); },
  });
  const run = (path, body) => { setError(null); act.mutate({ path, body }); };
  const missing = missingField(form, today());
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
    {bill.items.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer text-xs font-medium text-stone-700">{bill.items.length} {bill.items.length === 1 ? "item" : "items"} on this bill</summary>
      <ul className="mt-1 divide-y">{bill.items.map((i, n) => <li key={n} className="flex justify-between gap-3 py-1.5 text-xs"><span className="min-w-0 break-words">{i.name}{i.quantity ? ` × ${i.quantity}` : ""}</span><span className="shrink-0 tabular-nums">{i.amount == null ? "—" : money(i.amount)}</span></li>)}</ul>
    </details>}
    {editing && <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3">
      <label className={field}>Total (₹)<Input type="number" inputMode="decimal" min="0.01" step="0.01" value={form.amount} onChange={set("amount")} /></label>
      <label className={field}>Bill date<Input type="date" max={today()} value={form.billDate} onChange={set("billDate")} /></label>
      <label className={field}>Supplier<Input maxLength={120} value={form.vendorName} onChange={set("vendorName")} /></label>
      <label className={field}>Category<select className="h-9 rounded-md border bg-white px-2 text-sm" value={form.category} onChange={set("category")}><option value="" disabled>Choose…</option>{Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className={field}>What was bought<Input maxLength={160} value={form.summary} onChange={set("summary")} /></label>
      <label className={field}>Bill number<Input maxLength={60} value={form.billNumber} onChange={set("billNumber")} /></label>
    </div>}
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
