import { useDeferredValue, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { ArrowDownIcon, ArrowUpIcon, BasketIcon, PintGlassIcon as BottleIcon, CaretDownIcon, CaretLeftIcon, CaretRightIcon, HouseLineIcon, LightningIcon, MagnifyingGlassIcon, PackageIcon, PercentIcon, ReceiptIcon, TruckIcon, UsersIcon, WrenchIcon, XIcon } from "@phosphor-icons/react";
import { apiClient } from "@/services";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { BillStock } from "@/components/admin/BillStock";
import { BillThumb, BillViewer, ItemList, shortDate, today } from "@/components/admin/ExpenseBills";
import { EXPENSE_CATEGORIES, PERIODS, comparisonRange, comparisonText, groupByDate, periodLabel, periodRange, priceChange, quantityText, rupees, shiftMonth } from "@/lib/expenseBills";

const ledger = "/api/admin/location-expenses", bills = "/api/admin/expense-bills";
const get = async (url, params) => (await apiClient.get(url, { params })).data;
const ICONS = { INGREDIENTS: BasketIcon, MRP_STOCK: BottleIcon, PACKAGING: PackageIcon, SALARIES: UsersIcon, UTILITIES: LightningIcon, RENT: HouseLineIcon, MAINTENANCE: WrenchIcon, TRANSPORT: TruckIcon, COMMISSION: PercentIcon };
function CategoryIcon({ category }) { const Icon = ICONS[category] || ReceiptIcon; return <Icon weight="duotone" aria-hidden="true" />; }
const count = (n, one, many) => `${n} ${Number(n) === 1 ? one : many}`;
function Sheet({ onClose, children }) {
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="kh kh-sheet sm:max-w-md">{children}</DialogContent></Dialog>;
}

/** The cover: which period, how much, and how that compares. */
export function ExpenseCover({ locationId, baseKey, range, onRange }) {
  const [choosing, setChoosing] = useState(false);
  const summary = useSummary(locationId, baseKey, range), comparison = comparisonRange(range, today());
  const before = useQuery({ queryKey: [...baseKey, "summary", { from: comparison?.from, to: comparison?.to }], enabled: comparison != null, queryFn: () => get(ledger, { locationId, from: comparison.from, to: comparison.to }) });
  const next = shiftMonth(range, 1, today());
  return <section className="kh-cover" aria-label="Total spent">
    <div className="kh-month">
      <button type="button" aria-label="Month before" onClick={() => onRange(shiftMonth(range, -1, today()))}><CaretLeftIcon weight="bold" /></button>
      <button type="button" className="kh-period" aria-haspopup="dialog" onClick={() => setChoosing(true)}>{periodLabel(range)} <CaretDownIcon weight="bold" /><span className="sr-only">Change period</span></button>
      <button type="button" aria-label="Month after" disabled={!next} onClick={() => onRange(next)}><CaretRightIcon weight="bold" /></button>
    </div>
    <p className="kh-total">{summary.data ? rupees(summary.data.total) : summary.isError ? "Not loaded" : "…"}</p>
    <p className="kh-compare">{summary.isError ? <button type="button" className="relative z-10 underline" onClick={() => summary.refetch()}>Try again</button> : summary.data && (comparisonText(summary.data.total, before.data?.total, comparison) || "spent")}</p>
    {choosing && <PeriodSheet range={range} onClose={() => setChoosing(false)} onRange={r => { onRange(r); setChoosing(false); }} />}
  </section>;
}
const useSummary = (locationId, baseKey, range) => useQuery({ queryKey: [...baseKey, "summary", range], queryFn: () => get(ledger, { locationId, ...range }) });

function PeriodSheet({ range, onRange, onClose }) {
  const [dates, setDates] = useState(range);
  return <Sheet onClose={onClose}><DialogTitle className="kh-title">Show expenses from</DialogTitle>
    <div className="kh-choices">{Object.entries(PERIODS).map(([k, v]) => { const r = periodRange(k, today()); return <button type="button" key={k} className="kh-btn" aria-pressed={r.from === range.from && r.to === range.to} onClick={() => onRange(r)}>{v}</button>; })}</div>
    <form className="kh-fields" onSubmit={e => { e.preventDefault(); onRange(dates); }}>
      <label className="kh-field">From<input type="date" required max={dates.to} value={dates.from} onChange={e => setDates({ ...dates, from: e.target.value })} /></label>
      <label className="kh-field">To<input type="date" required min={dates.from} max={today()} value={dates.to} onChange={e => setDates({ ...dates, to: e.target.value })} /></label>
      <button type="submit" className="kh-btn kh-go kh-wide">Show these dates</button>
    </form>
  </Sheet>;
}

export default function ExpenseHistory({ locationId, baseKey, range, onChanged }) {
  const [tab, setTab] = useState("expenses"), [category, setCategory] = useState(null), [search, setSearch] = useState("");
  const [open, setOpen] = useState(null), [item, setItem] = useState(null);
  const q = useDeferredValue(search.trim());
  const categories = [...(useSummary(locationId, baseKey, range).data?.categories || [])].sort((a, b) => b.amount - a.amount);
  if (category && !categories.some(c => c.category === category)) categories.push({ category, amount: 0 });
  const show = next => { setTab(next); setSearch(""); };

  return <>
    {categories.length > 0 && <div className="kh-cats" role="group" aria-label="Filter by category">{categories.map(c => <button type="button" key={c.category} className="kh-cat" aria-pressed={category === c.category} onClick={() => { setCategory(v => v === c.category ? null : c.category); show("expenses"); }}>
      <CategoryIcon category={c.category} />{EXPENSE_CATEGORIES[c.category] || c.category} <b>{rupees(c.amount)}</b>{category === c.category && <XIcon aria-label="Remove filter" />}</button>)}</div>}
    <section data-testid="expense-history">
      <div role="tablist" aria-label="View" className="kh-tabs">{[["expenses", "Expenses"], ["items", "Items"], ["suppliers", "Suppliers"]].map(([k, v]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => show(k)}>{v}</button>)}</div>
      <div className="kh-search"><MagnifyingGlassIcon aria-hidden="true" />
        <input type="text" enterKeyHint="search" maxLength={80} aria-label="Search" placeholder={tab === "expenses" ? "Item, supplier or bill number" : tab === "items" ? "Find an item" : "Find a supplier"} value={search} onChange={e => setSearch(e.target.value)} />
        {search && <button type="button" aria-label="Clear search" onClick={() => setSearch("")}><XIcon /></button>}
      </div>
      {tab === "expenses" && <Expenses {...{ locationId, baseKey, range, q, category }} onOpen={setOpen} />}
      {tab === "items" && <Items {...{ locationId, baseKey, range, q }} onOpen={setItem} />}
      {tab === "suppliers" && <Suppliers {...{ locationId, baseKey, range, q }} onOpen={name => { setCategory(null); setTab("expenses"); setSearch(name); }} />}
    </section>
    {open && <ExpenseReceipt expense={open} locationId={locationId} baseKey={baseKey} onItem={setItem} onClose={() => setOpen(null)} onVoided={() => { setOpen(null); onChanged(); }} />}
    {item && <ItemPrices item={item} locationId={locationId} baseKey={baseKey} onClose={() => setItem(null)} />}
  </>;
}

function Failed({ query, what }) {
  return <p role="alert" className="kh-error kh-gap">Unable to load {what}. <button type="button" className="kh-link" onClick={() => query.refetch()}>Try again</button></p>;
}
function State({ query, empty, what, children }) {
  if (query.isPending) return <p role="status" className="kh-note kh-gap">Loading {what}…</p>;
  if (query.isError) return <Failed query={query} what={what} />;
  return empty ? <div className="kh-empty">{empty}</div> : children;
}

function Expenses({ locationId, baseKey, range, q, category, onOpen }) {
  const query = useInfiniteQuery({
    queryKey: [...baseKey, "history", q || range, q, category], initialPageParam: 0,
    queryFn: ({ pageParam }) => get(`${bills}/history`, { locationId, ...range, q: q || undefined, category: category || undefined, offset: pageParam }),
    getNextPageParam: (last, all) => last.more ? all.length * 50 : undefined,
  });
  const rows = query.data?.pages.flatMap(p => p.expenses) || [];
  return <State query={query} what="expenses" empty={!rows.length && (q ? <><b>Nothing found for “{q}”</b>Try a shorter word or the supplier's name.</> : category ? <><b>Nothing in this category</b>Tap the category again to see everything.</> : <><b>No expenses in {periodLabel(range)}</b>Scan a bill to add the first one, or look at another month.</>)}>
    {q && <p className="kh-note kh-gap">Showing matches from all dates</p>}
    {groupByDate(rows).map(g => <div key={g.date}>
      <h3 className="kh-day">{shortDate(g.date)}</h3>
      <ul className="kh-rows">{g.rows.map(x => <li key={x.id}><button type="button" className={`kh-row ${x.voided ? "kh-void" : ""}`} onClick={() => onOpen(x)}>
        <span className="kh-mark"><CategoryIcon category={x.category} /></span>
        <span className="kh-main"><span className="kh-name">{x.vendorName || x.description}</span><span className="kh-sub">{x.voided ? "Voided" : x.matchedItems ? `Bought ${x.matchedItems}` : x.vendorName && x.summary || EXPENSE_CATEGORIES[x.category] || x.category}</span></span>
        <span className="kh-end"><span className="kh-amount">{rupees(x.amount)}</span>{x.itemCount > 0 && <span className="kh-sub">{count(x.itemCount, "item", "items")}</span>}</span>
      </button></li>)}</ul>
    </div>)}
    {query.hasNextPage && <button type="button" className="kh-btn kh-gap w-full" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{query.isFetchingNextPage ? "Loading…" : "Show more"}</button>}
  </State>;
}

function PriceChange({ item }) {
  const change = priceChange(item);
  if (change == null) return null;
  const Icon = change > 0 ? ArrowUpIcon : ArrowDownIcon;
  return <span className={change > 0 ? "kh-up" : "kh-down"}><Icon weight="bold" aria-hidden="true" />{Math.abs(change)}%<span className="sr-only">{change > 0 ? "dearer" : "cheaper"} than last time</span></span>;
}

function Items({ locationId, baseKey, range, q, onOpen }) {
  const query = useQuery({ queryKey: [...baseKey, "items", range], queryFn: () => get(`${bills}/items`, { locationId, ...range }) });
  const rows = (query.data || []).filter(i => i.name.toLowerCase().includes(q.toLowerCase()));
  return <State query={query} what="items" empty={!rows.length && (q ? <><b>No “{q}” in {periodLabel(range)}</b>Search under Expenses to look through all dates.</> : <><b>No items in {periodLabel(range)}</b>Approve a bill and everything on it is listed here.</>)}>
    <ul className="kh-rows kh-gap">{rows.map(i => <li key={i.key}><button type="button" className="kh-row" onClick={() => onOpen(i)}>
      <span className="kh-mark" aria-hidden="true">{i.name.slice(0, 1).toUpperCase()}</span>
      <span className="kh-main"><span className="kh-name">{i.name}</span><span className="kh-sub">{i.lastRate ? `${rupees(i.lastRate)}${i.unit ? `/${i.unit}` : " each"}` : `On ${count(i.times, "bill", "bills")}`}{i.quantity != null && `, bought ${quantityText(i.quantity, i.unit)}`}</span></span>
      <span className="kh-end"><span className="kh-amount">{i.total == null ? "No price" : rupees(i.total)}</span><PriceChange item={i} /></span>
    </button></li>)}</ul>
  </State>;
}

function Suppliers({ locationId, baseKey, range, q, onOpen }) {
  const query = useQuery({ queryKey: [...baseKey, "suppliers", range], queryFn: () => get(`${bills}/suppliers`, { locationId, ...range }) });
  const rows = (query.data || []).filter(s => s.name.toLowerCase().includes(q.toLowerCase()));
  return <State query={query} what="suppliers" empty={!rows.length && (q ? <><b>No “{q}” in {periodLabel(range)}</b>Search under Expenses to look through all dates.</> : <><b>No suppliers in {periodLabel(range)}</b>Approve a bill and its supplier is listed here.</>)}>
    <ul className="kh-rows kh-gap">{rows.map(s => <li key={s.name}><button type="button" className="kh-row" onClick={() => onOpen(s.name)}>
      <span className="kh-mark" aria-hidden="true">{s.name.slice(0, 1).toUpperCase()}</span>
      <span className="kh-main"><span className="kh-name">{s.name}</span><span className="kh-sub">Last bill {shortDate(s.lastDate)}</span></span>
      <span className="kh-end"><span className="kh-amount">{rupees(s.total)}</span><span className="kh-sub">{count(s.bills, "bill", "bills")}</span></span>
    </button></li>)}</ul>
  </State>;
}

function ExpenseReceipt({ expense: x, locationId, baseKey, onItem, onClose, onVoided }) {
  const [viewing, setViewing] = useState(false), [stocking, setStocking] = useState(false), [voiding, setVoiding] = useState(false), [reason, setReason] = useState("");
  const bill = useQuery({ queryKey: [...baseKey, "bill", x.billId], queryFn: () => get(`${bills}/${x.billId}`, { locationId }), enabled: x.billId != null });
  const cancel = useMutation({ mutationFn: () => apiClient.post(`${ledger}/${x.id}/void`, { reason: reason.trim() }, { params: { locationId } }), onSuccess: onVoided });
  const b = bill.data;
  return <Sheet onClose={onClose}>
    <p className="kh-h pr-10">{EXPENSE_CATEGORIES[x.category] || x.category}</p>
    <div className="kh-receipt">
      <header><DialogTitle className="kh-title">{x.vendorName || x.description}</DialogTitle>
        <p>{b?.billNumber && `Bill ${b.billNumber}, `}{shortDate(x.expenseDate)}</p>{b?.vendorGstin && <p>GSTIN {b.vendorGstin}</p>}</header>
      {x.billId != null && (bill.isPending ? <p role="status" className="kh-note kh-gap text-center">Loading items…</p> : bill.isError ? <Failed query={bill} what="this bill" /> : b.items.length > 0 && <ItemList items={b.items} onSelect={onItem} />)}
      {b?.taxAmount && <p className="kh-sum m-0"><span>{b.gstCredit ? "GST, claimed back" : "Tax included"}</span><span>{rupees(b.taxAmount)}</span></p>}
      <p className="kh-sum kh-grand m-0"><span>{x.voided ? "Voided" : "Total"}</span><b className={x.voided ? "line-through" : ""}>{rupees(x.amount)}</b></p>
    </div>
    {x.voided && <p className="kh-note">Voided because: {x.voidReason}</p>}
    {b && <div className="flex items-center gap-3"><BillThumb bill={b} locationId={locationId} onOpen={() => setViewing(true)} /><div><p className="kh-name m-0">Original bill</p>{b.items.length > 0 && <p className="kh-note">Tap any item above to see what you paid before.</p>}</div></div>}
    {!x.voided && b?.category === "MRP_STOCK" && !b.stocked && <button type="button" className="kh-btn kh-go" onClick={() => setStocking(true)}>Add this stock to the shelf</button>}
    {stocking && <BillStock bill={{ id: b.id, items: b.items, amount: x.amount, tax: b.taxAmount, credit: b.gstCredit }} locationId={locationId} onClose={() => { setStocking(false); bill.refetch(); }} />}
    {!x.voided && (voiding ? <form onSubmit={e => { e.preventDefault(); cancel.mutate(); }}>
      <label className="kh-field">Why is this entry wrong?<input required maxLength={240} value={reason} onChange={e => setReason(e.target.value)} /></label>
      {cancel.isError && <p role="alert" className="kh-error kh-gap">Unable to void this expense. Please try again.</p>}
      <div className="kh-actions"><button type="submit" className="kh-btn kh-danger flex-1" disabled={cancel.isPending || !reason.trim()}>Void expense</button><button type="button" className="kh-btn flex-1" onClick={() => setVoiding(false)}>Keep it</button></div>
    </form> : <button type="button" className="kh-btn kh-quiet self-start" onClick={() => setVoiding(true)}>Entered by mistake?</button>)}
    {viewing && <BillViewer bill={b} locationId={locationId} onClose={() => setViewing(false)} />}
  </Sheet>;
}

function ItemPrices({ item, locationId, baseKey, onClose }) {
  const [bill, setBill] = useState(null);
  const query = useQuery({ queryKey: [...baseKey, "purchases", item.key], queryFn: () => get(`${bills}/items/purchases`, { locationId, key: item.key }) });
  const rows = query.data || [], rates = rows.filter(r => r.rate && r.unit === rows[0].unit).map(r => Number(r.rate)), per = rows[0]?.unit ? ` per ${rows[0].unit}` : "";
  return <Sheet onClose={onClose}>
    <DialogTitle className="kh-title">{item.name}{per && <span className="kh-soft font-medium">, price{per}</span>}</DialogTitle>
    <State query={query} what="past prices" empty={!rows.length && <><b>No past prices yet</b>They appear once a bill with this item is approved.</>}>
      {rates.length > 1 && <dl className="kh-stats"><div><dt>Latest</dt><dd>{rupees(rates[0])}</dd></div><div><dt>Lowest</dt><dd>{rupees(Math.min(...rates))}</dd></div><div><dt>Highest</dt><dd>{rupees(Math.max(...rates))}</dd></div></dl>}
      <ul className="kh-rows">{rows.map(r => <li key={r.id}><button type="button" className="kh-row" aria-label={`View bill from ${shortDate(r.date)}`} onClick={() => setBill({ id: r.billId, pages: r.pages, vendorName: r.vendorName })}>
        <span className="kh-mark"><ReceiptIcon weight="duotone" /></span>
        <span className="kh-main"><span className="kh-name">{shortDate(r.date)}</span><span className="kh-sub">{r.vendorName}</span></span>
        <span className="kh-end"><span className="kh-amount">{r.rate ? rupees(r.rate) : "No price"}</span><span className="kh-sub">{quantityText(r.quantity, r.unit)}{r.amount && ` for ${rupees(r.amount)}`}</span></span>
      </button></li>)}</ul>
      {rows.length === 1 && <p className="kh-note">Bought once so far. Price changes show here from the second bill.</p>}
    </State>
    {bill && <BillViewer bill={bill} locationId={locationId} onClose={() => setBill(null)} />}
  </Sheet>;
}
