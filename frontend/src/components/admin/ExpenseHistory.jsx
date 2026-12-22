import { useDeferredValue, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { ArrowDownIcon, ArrowUpIcon, CaretRightIcon, MagnifyingGlassIcon, ReceiptIcon, XIcon } from "@phosphor-icons/react";
import { apiClient } from "@/services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { BillImage, BillViewer, ItemList, money, shortDate, today } from "@/components/admin/ExpenseBills";
import { EXPENSE_CATEGORIES, PERIODS, groupByDate, periodRange, priceChange, quantityText } from "@/lib/expenseBills";

const ledger = "/api/admin/location-expenses", bills = "/api/admin/expense-bills";
const get = async (url, params) => (await apiClient.get(url, { params })).data;
const chip = on => `h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium ${on ? "border-primary bg-primary text-primary-foreground" : "bg-white text-stone-700"}`;
const panel = "flex max-h-[90dvh] w-[calc(100%-1rem)] max-w-lg flex-col gap-3 overflow-y-auto p-4 sm:max-w-lg";

export default function ExpenseHistory({ locationId, baseKey, period, range, onPeriod, onChanged }) {
  const [tab, setTab] = useState("expenses"), [category, setCategory] = useState(null), [search, setSearch] = useState("");
  const [open, setOpen] = useState(null), [item, setItem] = useState(null), [custom, setCustom] = useState(null);
  const q = useDeferredValue(search.trim());
  const summary = useQuery({ queryKey: [...baseKey, "summary", range], queryFn: () => get(ledger, { locationId, ...range }) });
  const shown = summary.data?.categories || [], biggest = Math.max(1, ...shown.map(c => Number(c.amount)));

  return <section className="space-y-3" data-testid="expense-history">
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]" role="group" aria-label="Period">
      {Object.entries(PERIODS).map(([k, v]) => <button type="button" key={k} aria-pressed={period === k} className={chip(period === k)} onClick={() => { setCustom(null); onPeriod(k, periodRange(k, today())); }}>{v}</button>)}
      <button type="button" aria-pressed={period === "custom"} className={chip(period === "custom")} onClick={() => setCustom(range)}>{period === "custom" ? `${shortDate(range.from)} – ${shortDate(range.to)}` : "Dates…"}</button>
    </div>
    {custom && <form className="grid grid-cols-2 gap-2 rounded-xl border bg-white p-3" onSubmit={e => { e.preventDefault(); onPeriod("custom", custom); setCustom(null); }}>
      <label className="min-w-0 text-xs font-medium text-stone-700">From<Input type="date" required max={custom.to} value={custom.from} onChange={e => setCustom({ ...custom, from: e.target.value })} /></label>
      <label className="min-w-0 text-xs font-medium text-stone-700">To<Input type="date" required min={custom.from} value={custom.to} onChange={e => setCustom({ ...custom, to: e.target.value })} /></label>
      <Button className="h-10" type="submit">Show</Button><Button className="h-10" type="button" variant="outline" onClick={() => setCustom(null)}>Cancel</Button>
    </form>}

    <div className="rounded-xl border bg-white p-4">
      {summary.isPending ? <p role="status" className="text-sm text-stone-600">Loading…</p> : summary.isError ? <Failed retry={summary.refetch} what="the total" /> : <>
        <p className="text-sm text-stone-600">Total spent</p><p className="text-3xl font-bold tabular-nums">{money(summary.data.total)}</p>
        {shown.length > 0 && <ul className="mt-3 space-y-1">{[...shown].sort((a, b) => b.amount - a.amount).map(c => <li key={c.category}>
          <button type="button" aria-pressed={category === c.category} className={`w-full rounded-lg px-2 py-1.5 text-left ${category === c.category ? "bg-stone-100" : ""}`} onClick={() => { setCategory(v => v === c.category ? null : c.category); setTab("expenses"); setSearch(""); }}>
            <span className="flex justify-between gap-2 text-sm"><span>{EXPENSE_CATEGORIES[c.category] || c.category}</span><strong className="tabular-nums">{money(c.amount)}</strong></span>
            <span className="mt-1 block h-1.5 rounded-full bg-stone-100"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(2, Number(c.amount) / biggest * 100)}%` }} /></span>
          </button></li>)}</ul>}
      </>}
    </div>

    <div role="tablist" aria-label="View" className="grid grid-cols-3 gap-1 rounded-xl bg-stone-200/70 p-1">
      {[["expenses", "Expenses"], ["items", "Items"], ["suppliers", "Suppliers"]].map(([k, v]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`h-9 rounded-lg text-sm font-semibold ${tab === k ? "bg-white shadow-sm" : "text-stone-600"}`} onClick={() => { setTab(k); setSearch(""); }}>{v}</button>)}
    </div>
    <div className="relative"><MagnifyingGlassIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-500" />
      <Input className="h-11 bg-white pl-9 pr-10" type="text" enterKeyHint="search" maxLength={80} aria-label="Search" placeholder={tab === "expenses" ? "Search item, supplier or bill number" : tab === "items" ? "Search items" : "Search suppliers"} value={search} onChange={e => setSearch(e.target.value)} />
      {search && <button type="button" aria-label="Clear search" className="absolute right-0 top-0 grid size-11 place-items-center" onClick={() => setSearch("")}><XIcon className="size-4" /></button>}
    </div>
    {tab === "expenses" && category && <button type="button" className={`${chip(true)} inline-flex items-center gap-1.5`} onClick={() => setCategory(null)}>{EXPENSE_CATEGORIES[category]} <XIcon className="size-3.5" /><span className="sr-only">Remove filter</span></button>}

    {tab === "expenses" && <Expenses {...{ locationId, baseKey, range, q, category }} onOpen={setOpen} />}
    {tab === "items" && <Items {...{ locationId, baseKey, range, q }} onOpen={setItem} />}
    {tab === "suppliers" && <Suppliers {...{ locationId, baseKey, range, q }} onOpen={name => { setTab("expenses"); setCategory(null); setSearch(name); }} />}
    {open && <ExpenseDetail expense={open} locationId={locationId} baseKey={baseKey} onItem={setItem} onClose={() => setOpen(null)} onVoided={() => { setOpen(null); onChanged(); }} />}
    {item && <ItemDetail item={item} locationId={locationId} baseKey={baseKey} onClose={() => setItem(null)} />}
  </section>;
}

function Failed({ retry, what }) {
  return <div role="alert" className="text-sm text-red-700">Unable to load {what}. <Button variant="outline" size="sm" onClick={() => retry()}>Retry</Button></div>;
}
function State({ query, empty, what, children }) {
  if (query.isPending) return <p role="status" className="rounded-xl border bg-white p-4 text-sm text-stone-600">Loading…</p>;
  if (query.isError) return <div className="rounded-xl border bg-white p-4"><Failed retry={query.refetch} what={what} /></div>;
  if (empty) return <p className="rounded-xl border bg-white p-4 text-sm text-stone-600">{empty}</p>;
  return children;
}

function Expenses({ locationId, baseKey, range, q, category, onOpen }) {
  const query = useInfiniteQuery({
    queryKey: [...baseKey, "history", q || range, q, category], initialPageParam: 0,
    queryFn: ({ pageParam }) => get(`${bills}/history`, { locationId, ...range, q: q || undefined, category: category || undefined, offset: pageParam }),
    getNextPageParam: (last, all) => last.more ? all.length * 50 : undefined,
  });
  const rows = query.data?.pages.flatMap(p => p.expenses) || [];
  return <State query={query} what="expenses" empty={!rows.length && (q ? `Nothing found for “${q}”.` : "No expenses in this period.")}>
    {q && <p className="px-1 text-xs text-stone-600">Results from all dates</p>}
    {groupByDate(rows).map(g => <div key={g.date} className="overflow-hidden rounded-xl border bg-white">
      <h3 className="flex justify-between border-b bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-700"><span>{shortDate(g.date)}</span></h3>
      <ul className="divide-y">{g.rows.map(x => <li key={x.id}><button type="button" className="flex w-full items-center gap-3 px-3 py-2.5 text-left" onClick={() => onOpen(x)}>
        <span className={`min-w-0 flex-1 ${x.voided ? "text-stone-500 line-through" : ""}`}><span className="block truncate text-sm font-semibold">{x.vendorName || x.description}</span>
          <span className="block truncate text-xs text-stone-600">{x.matchedItems ? `Bought: ${x.matchedItems}` : [EXPENSE_CATEGORIES[x.category] || x.category, x.itemCount > 0 && `${x.itemCount} ${x.itemCount === 1 ? "item" : "items"}`, x.vendorName && x.summary].filter(Boolean).join(" · ")}</span></span>
        {x.billId && <ReceiptIcon className="size-4 shrink-0 text-stone-500" aria-label="Has a bill" />}
        <strong className={`shrink-0 text-sm tabular-nums ${x.voided ? "text-stone-500 line-through" : ""}`}>{money(x.amount)}</strong><CaretRightIcon className="size-3.5 shrink-0 text-stone-400" />
      </button></li>)}</ul>
    </div>)}
    {query.hasNextPage && <Button className="h-11 w-full" variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{query.isFetchingNextPage ? "Loading…" : "Show more"}</Button>}
  </State>;
}

function Change({ item }) {
  const change = priceChange(item);
  if (change == null) return null;
  const up = change > 0, Icon = up ? ArrowUpIcon : ArrowDownIcon;
  return <span className={`inline-flex items-center gap-0.5 font-semibold ${up ? "text-red-700" : "text-green-800"}`}><Icon weight="bold" className="size-3" />{Math.abs(change)}%<span className="sr-only">{up ? "more" : "less"} than last time</span></span>;
}

function Items({ locationId, baseKey, range, q, onOpen }) {
  const query = useQuery({ queryKey: [...baseKey, "items", range], queryFn: () => get(`${bills}/items`, { locationId, ...range }) });
  const rows = (query.data || []).filter(i => i.name.toLowerCase().includes(q.toLowerCase()));
  return <State query={query} what="items" empty={!rows.length && (q ? `No item matches “${q}” in this period.` : "Items appear here once you approve a bill.")}>
    <ul className="divide-y overflow-hidden rounded-xl border bg-white">{rows.map(i => <li key={i.key}><button type="button" className="flex w-full items-center gap-3 px-3 py-2.5 text-left" onClick={() => onOpen(i)}>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{i.name}</span>
        <span className="block text-xs text-stone-600">{[i.quantity != null ? quantityText(i.quantity, i.unit) : `${i.times} ${i.times === 1 ? "bill" : "bills"}`, i.lastRate && `last ${money(i.lastRate)}${i.unit ? `/${i.unit}` : ""}`].filter(Boolean).join(" · ")} <Change item={i} /></span></span>
      <strong className="shrink-0 text-sm tabular-nums">{i.total == null ? "—" : money(i.total)}</strong><CaretRightIcon className="size-3.5 shrink-0 text-stone-400" />
    </button></li>)}</ul>
  </State>;
}

function Suppliers({ locationId, baseKey, range, q, onOpen }) {
  const query = useQuery({ queryKey: [...baseKey, "suppliers", range], queryFn: () => get(`${bills}/suppliers`, { locationId, ...range }) });
  const rows = (query.data || []).filter(s => s.name.toLowerCase().includes(q.toLowerCase()));
  return <State query={query} what="suppliers" empty={!rows.length && (q ? `No supplier matches “${q}” in this period.` : "Suppliers appear here once you approve a bill.")}>
    <ul className="divide-y overflow-hidden rounded-xl border bg-white">{rows.map(s => <li key={s.name}><button type="button" className="flex w-full items-center gap-3 px-3 py-2.5 text-left" onClick={() => onOpen(s.name)}>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{s.name}</span><span className="block text-xs text-stone-600">{s.bills} {s.bills === 1 ? "bill" : "bills"} · last {shortDate(s.lastDate)}</span></span>
      <strong className="shrink-0 text-sm tabular-nums">{money(s.total)}</strong><CaretRightIcon className="size-3.5 shrink-0 text-stone-400" />
    </button></li>)}</ul>
  </State>;
}

function ExpenseDetail({ expense: x, locationId, baseKey, onItem, onClose, onVoided }) {
  const [viewing, setViewing] = useState(false), [voiding, setVoiding] = useState(false), [reason, setReason] = useState("");
  const bill = useQuery({ queryKey: [...baseKey, "bill", x.billId], queryFn: () => get(`${bills}/${x.billId}`, { locationId }), enabled: x.billId != null });
  const cancel = useMutation({ mutationFn: () => apiClient.post(`${ledger}/${x.id}/void`, { reason: reason.trim() }, { params: { locationId } }), onSuccess: onVoided });
  const b = bill.data;
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className={panel}>
    <DialogTitle className="break-words pr-8 text-base">{x.vendorName || x.description}</DialogTitle>
    <div className="flex gap-3">
      {b && <button type="button" onClick={() => setViewing(true)} aria-label="View bill" className="relative h-24 w-20 shrink-0 overflow-hidden rounded-lg border bg-stone-50"><BillImage bill={b} locationId={locationId} className="h-full w-full object-cover object-top" /><span className="absolute inset-x-0 bottom-0 bg-black/60 py-0.5 text-center text-[11px] font-medium text-white">View</span></button>}
      <div className="min-w-0"><p className="text-2xl font-bold tabular-nums">{money(x.amount)}</p>
        <p className="text-sm text-stone-600">{shortDate(x.expenseDate)} · {EXPENSE_CATEGORIES[x.category] || x.category}</p>
        {b?.billNumber && <p className="text-sm text-stone-600">Bill {b.billNumber}</p>}{b?.taxAmount && <p className="text-sm text-stone-600">Tax {money(b.taxAmount)}</p>}{b?.vendorGstin && <p className="break-all text-xs text-stone-600">GSTIN {b.vendorGstin}</p>}</div>
    </div>
    {x.voided && <p className="rounded-lg bg-stone-100 p-2.5 text-sm">Voided: {x.voidReason}</p>}
    {x.billId != null && (bill.isPending ? <p role="status" className="text-sm text-stone-600">Loading bill…</p> : bill.isError ? <Failed retry={bill.refetch} what="the bill" /> :
      b.items.length > 0 ? <div><h3 className="text-sm font-semibold">Items</h3><p className="text-xs text-stone-600">Tap an item to see its past prices.</p><ItemList items={b.items} onSelect={onItem} /></div> : <p className="text-sm text-stone-600">No items were recorded for this bill.</p>)}
    {!x.voided && (voiding ? <form className="space-y-2 border-t pt-3" onSubmit={e => { e.preventDefault(); cancel.mutate(); }}>
      <label className="block text-xs font-medium text-stone-700">Why is this entry wrong?<Input required maxLength={240} value={reason} onChange={e => setReason(e.target.value)} /></label>
      {cancel.isError && <p role="alert" className="text-sm text-red-700">Unable to void this expense. Please try again.</p>}
      <div className="flex gap-2"><Button className="h-10 flex-1" variant="destructive" type="submit" disabled={cancel.isPending || !reason.trim()}>Void expense</Button><Button className="h-10 flex-1" type="button" variant="outline" onClick={() => setVoiding(false)}>Keep</Button></div>
    </form> : <Button className="h-10 self-start text-stone-600" variant="ghost" onClick={() => setVoiding(true)}>Void this expense</Button>)}
    {viewing && <BillViewer bill={b} locationId={locationId} onClose={() => setViewing(false)} />}
  </DialogContent></Dialog>;
}

function ItemDetail({ item, locationId, baseKey, onClose }) {
  const [bill, setBill] = useState(null);
  const query = useQuery({ queryKey: [...baseKey, "purchases", item.key], queryFn: () => get(`${bills}/items/purchases`, { locationId, key: item.key }) });
  const rows = query.data || [], rates = rows.filter(r => r.rate && r.unit === rows[0]?.unit).map(r => Number(r.rate));
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className={panel}>
    <DialogTitle className="break-words pr-8 text-base">{item.name}</DialogTitle>
    <State query={query} what="past purchases" empty={!rows.length && "No approved purchases yet."}>
      {rates.length > 1 && <dl className="grid grid-cols-3 gap-2 text-center">{[["Latest", rates[0]], ["Lowest", Math.min(...rates)], ["Highest", Math.max(...rates)]].map(([k, v]) => <div key={k} className="rounded-lg bg-stone-50 p-2"><dt className="text-xs text-stone-600">{k}{rows[0].unit ? ` /${rows[0].unit}` : ""}</dt><dd className="text-sm font-bold tabular-nums">{money(v)}</dd></div>)}</dl>}
      <h3 className="text-sm font-semibold">Purchases</h3>
      <ul className="-mt-2 divide-y">{rows.map(r => <li key={r.id}><button type="button" className="flex w-full items-center gap-3 py-2 text-left" onClick={() => setBill({ id: r.billId, pages: r.pages, fileName: r.vendorName || "Bill" })}>
        <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{shortDate(r.date)}</span><span className="block truncate text-xs text-stone-600">{[r.vendorName, quantityText(r.quantity, r.unit)].filter(Boolean).join(" · ")}</span></span>
        <span className="shrink-0 text-right"><span className="block text-sm font-semibold tabular-nums">{r.rate ? `${money(r.rate)}${r.unit ? `/${r.unit}` : ""}` : "—"}</span><span className="block text-xs tabular-nums text-stone-600">{r.amount ? money(r.amount) : ""}</span></span><ReceiptIcon className="size-4 shrink-0 text-stone-500" aria-label="View bill" />
      </button></li>)}</ul>
    </State>
    {bill && <BillViewer bill={bill} locationId={locationId} onClose={() => setBill(null)} />}
  </DialogContent></Dialog>;
}
