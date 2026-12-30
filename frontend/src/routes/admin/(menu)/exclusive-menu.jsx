import { useState } from "react";
import PropTypes from "prop-types";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CopyIcon, FileTextIcon, MagnifyingGlassIcon, MicrosoftExcelLogoIcon, PackageIcon, PhoneIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import ItemSheet from "@/components/exclusive/ItemSheet";
import { Photo, Sheet, Shelf, Split, Undo, day, money, today } from "@/components/exclusive/Parts";
import PaySheet, { METHODS } from "@/components/exclusive/PaySheet";
import StockSheet from "@/components/exclusive/StockSheet";
import SupplierSheet from "@/components/exclusive/SupplierSheet";
import Upload from "@/components/exclusive/Upload";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { brandsOf, dueText, filterItems, needsOf, shown, splitSale } from "@/lib/exclusiveMenu";
import { ROLE } from "@/lib/roles";
import { copyExclusiveMenu, exclusiveError, exclusiveMenuOptions, undoStockBill, undoSupplierPayment } from "@/services/exclusive-menu-service";
import { getMrpPurchaseFile } from "@/services/mrp-product-service";
import "@/styles/exclusive-menu.css";

export const Route = createFileRoute("/admin/(menu)/exclusive-menu")({ component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><ExclusiveMenuPage /></RoleGuard> });

function ExclusiveMenuPage() {
  const { activeLocationId, isAllLocations } = useActiveLocation();
  if (!activeLocationId || isAllLocations) return <main className="xm xm-page"><p className="xm-none"><b>Choose a food court</b>Each one has its own exclusive menu. Use the list at the top.</p></main>;
  return <Menu key={activeLocationId} locationId={activeLocationId} />;
}

function Menu({ locationId }) {
  const query = useQuery(exclusiveMenuOptions(locationId)), menu = query.data, [tab, setTab] = useState("items"), [sheet, setSheet] = useState(null), close = () => setSheet(null);
  if (query.isPending) return <main className="xm xm-page"><p className="xm-none" role="status">Loading…</p></main>;
  if (!menu) return <main className="xm xm-page"><p className="xm-none" role="alert"><b>The exclusive menu couldn&apos;t be loaded</b><button type="button" className="xm-link" onClick={() => query.refetch()}>Try again</button></p></main>;
  if (sheet?.kind === "upload") return <main className="xm-page"><Upload locationId={locationId} operatorRun={menu.operatorRun} onClose={close} /></main>;
  const owed = menu.suppliers.reduce((sum, supplier) => sum + Number(supplier.due), 0), item = sheet?.productId && menu.items.find(row => row.productId === sheet.productId);
  return <main className="xm xm-page">
    <nav className="xm-tabs" aria-label="Exclusive menu">{[["items", "Items", shown(menu).length], ["bills", "Stock bills", menu.bills.length], ["suppliers", "Suppliers", owed > 0 ? money(owed) : menu.suppliers.length]].map(([key, name, count]) => <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => setTab(key)}>{name}<small data-owed={(key === "suppliers" && owed > 0) || undefined}>{count}</small></button>)}</nav>
    {tab === "items" ? <><Month menu={menu} onAdd={() => setSheet({ kind: "item" })} onUpload={() => setSheet({ kind: "upload" })} onCopy={menu.others.length ? () => setSheet({ kind: "copy" }) : null} /><Items menu={menu} onOpen={productId => setSheet({ kind: "item", productId })} onStock={productId => setSheet({ kind: "stock", productId })} /></>
      : tab === "bills" ? <Bills menu={menu} locationId={locationId} onAdd={() => setSheet({ kind: "stock" })} onPay={(supplier, bill) => setSheet({ kind: "pay", supplier, bill })} />
        : <Suppliers menu={menu} locationId={locationId} onAdd={() => setSheet({ kind: "supplier" })} onEdit={supplier => setSheet({ kind: "supplier", supplier })} onPay={supplier => setSheet({ kind: "pay", supplier })} onStock={supplierId => setSheet({ kind: "stock", supplierId })} />}
    {sheet?.kind === "item" && <ItemSheet key={sheet.productId || "new"} menu={menu} item={item || null} locationId={locationId} onClose={close} onStock={() => setSheet({ kind: "stock", productId: sheet.productId })} />}
    {sheet?.kind === "stock" && <StockSheet menu={menu} locationId={locationId} productId={sheet.productId} supplierId={sheet.supplierId} onClose={close} />}
    {sheet?.kind === "pay" && <PaySheet supplier={sheet.supplier} bill={sheet.bill} locationId={locationId} onClose={close} />}
    {sheet?.kind === "supplier" && <SupplierSheet supplier={sheet.supplier} locationId={locationId} onClose={close} />}
    {sheet?.kind === "copy" && <Copy menu={menu} locationId={locationId} onClose={close} />}
  </main>;
}
const id = PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired, action = PropTypes.func.isRequired, whole = PropTypes.object.isRequired;
Menu.propTypes = { locationId: id };

function Month({ menu, onAdd, onUpload, onCopy }) {
  const { month } = menu, empty = !shown(menu).length, sales = Number(month.sales);
  const split = sales > 0 && { cost: Number(month.cost), gst: Number(month.gst), gateway: Number(month.gateway), operator: Number(month.operator), ours: Number(month.ours) };
  return <section className="xm-hero" data-empty={empty || undefined}>
    {empty ? <div className="xm-hello"><h2>Your own menu, made to earn</h2><p>Buy it, price it, and share a little with the operator. The app does the sums.</p><Shelf /></div>
      : <div className="xm-month"><h2>You earned this month</h2><strong>{money(month.ours)}</strong><p>{sales > 0 ? `From ${money(sales)} of sales, ${month.sold} sold` : "Nothing sold yet this month"}</p>{split && <Split split={split} />}</div>}
    <div className="xm-actions"><button type="button" onClick={onAdd}><PlusIcon weight="bold" aria-hidden="true" />Add item</button><button type="button" onClick={onUpload}><MicrosoftExcelLogoIcon weight="fill" aria-hidden="true" />Upload Excel</button>{onCopy && <button type="button" onClick={onCopy} aria-label={empty ? undefined : "Copy from another food court"}><CopyIcon weight="bold" aria-hidden="true" />{empty && "Copy from another food court"}</button>}</div>
  </section>;
}
Month.propTypes = { menu: whole, onAdd: action, onUpload: action, onCopy: PropTypes.func };

function Items({ menu, onOpen, onStock }) {
  const [search, setSearch] = useState(""), [brand, setBrand] = useState(""), [need, setNeed] = useState("");
  const needs = needsOf(menu), brands = brandsOf(menu), found = filterItems(menu, { search, brand, need }), removed = menu.items.length - shown(menu).length, groups = Map.groupBy ? Map.groupBy(found, item => item.category || "Other") : found.reduce((map, item) => map.set(item.category || "Other", [...(map.get(item.category || "Other") || []), item]), new Map());
  if (!menu.items.length) return <p className="xm-none"><b>No items yet</b>Add one, or upload the whole menu from Excel.</p>;
  return <>
    {needs.length > 0 && <div className="xm-needs" role="group" aria-label="Needs you">{needs.map(row => <button key={row.key} type="button" data-need={row.key} aria-pressed={need === row.key} onClick={() => setNeed(need === row.key ? "" : row.key)}><b>{row.count}</b>{row.label}{need === row.key && <XIcon weight="bold" aria-hidden="true" />}</button>)}</div>}
    <div className="xm-find"><label><MagnifyingGlassIcon weight="bold" aria-hidden="true" /><input type="search" aria-label="Search items" placeholder="Search items, brands or suppliers" value={search} onChange={event => setSearch(event.target.value)} /></label></div>
    {(brands.length > 1 || removed > 0) && <div className="xm-brands" role="group" aria-label="Brands"><button type="button" aria-pressed={!brand && need !== "removed"} onClick={() => { setBrand(""); setNeed(""); }}>All</button>{brands.map(row => <button key={row.name} type="button" aria-pressed={brand === row.name} onClick={() => setBrand(brand === row.name ? "" : row.name)}>{row.name}<small>{row.count}</small></button>)}{removed > 0 && <button type="button" aria-pressed={need === "removed"} onClick={() => setNeed(need === "removed" ? "" : "removed")}>Removed<small>{removed}</small></button>}</div>}
    {!found.length && <p className="xm-none"><b>Nothing matches</b><button type="button" className="xm-link" onClick={() => { setSearch(""); setBrand(""); setNeed(""); }}>Show everything</button></p>}
    {[...groups].map(([category, items]) => <section key={category} className="xm-group"><h3>{category}<small>{items.length}</small></h3><ul>{items.map(item => <Item key={item.productId} item={item} menu={menu} onOpen={onOpen} onStock={onStock} />)}</ul></section>)}
  </>;
}
Items.propTypes = { menu: whole, onOpen: action, onStock: action };

function Item({ item, menu, onOpen, onStock }) {
  const split = splitSale(item.price, item.cost, item.gstRate, menu.operatorRun ? item.sharePercent : null, menu), stock = Number(item.stock), state = stock <= 0 ? "out" : stock <= Number(item.lowStockAt) ? "low" : "in";
  const news = menu.operatorRun && item.sharePercent == null ? "Set the operator's share" : item.suggested != null && Number(item.price) < Number(item.suggested) ? `Costs more now. ${money(item.suggested)} would earn your ${Number(item.profitPercent)}%` : null;
  return <li data-hidden={!item.visible || undefined}><button type="button" className="xm-item" onClick={() => onOpen(item.productId)}><Photo item={item} />
    <span><b>{item.name}</b><small>{[item.brand, item.pack, item.supplierName].filter(Boolean).join(", ") || "No supplier yet"}</small></span><strong>{money(item.price)}<small>{split ? split.ours < 0 ? `lose ${money(-split.ours)}` : `keep ${money(split.ours)}` : "no cost"}</small></strong>
    {split && <Split split={split} legend={false} />}</button>
    <p><i data-stock={state}>{stock <= 0 ? "Out of stock" : `${stock} in stock`}</i>{!item.visible && !item.removed && <i>Hidden</i>}{Number(item.sold) > 0 && <i>{item.sold} sold this month</i>}{!item.removed && <button type="button" onClick={() => onStock(item.productId)}><PackageIcon weight="fill" aria-hidden="true" />Add stock</button>}</p>
    {news && !item.removed && <button type="button" className="xm-news" onClick={() => onOpen(item.productId)}>{news}</button>}</li>;
}
Item.propTypes = { item: whole, menu: whole, onOpen: action, onStock: action };

function Bills({ menu, locationId, onAdd, onPay }) {
  const [filter, setFilter] = useState("all"), left = bill => Number(bill.total) - Number(bill.paid), bills = menu.bills.filter(bill => filter === "all" || left(bill) > 0);
  const open = useMutation({ mutationFn: bill => getMrpPurchaseFile(locationId, bill.id), onSuccess: (blob, bill) => { const url = URL.createObjectURL(blob), link = document.createElement("a"); link.href = url; link.download = bill.fileName; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }, onError: () => toast.error("The bill couldn't be opened. Try again.") });
  return <><div className="xm-line"><p>What you bought. Each bill fills your stock and is in Bills &amp; Expenses.</p><button type="button" onClick={onAdd}><PlusIcon weight="bold" aria-hidden="true" />Add stock</button></div>
    {menu.bills.some(bill => left(bill) > 0) && <div className="xm-brands" role="group" aria-label="Bills"><button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All</button><button type="button" aria-pressed={filter === "open"} onClick={() => setFilter("open")}>To pay<small>{menu.bills.filter(bill => left(bill) > 0).length}</small></button></div>}
    {!menu.bills.length && <p className="xm-none"><b>No bills yet</b>Add what you bought, and the app works out the real cost of each pack.</p>}
    <ul className="xm-cards">{bills.map(bill => { const due = left(bill), late = due > 0 && bill.dueDate && bill.dueDate < today(); return <li key={bill.id}><div className="xm-row"><span><b>{bill.supplierName}</b><small>{bill.billNumber}, {day(bill.billDate)}</small></span><strong>{money(bill.total)}<small data-tone={due <= 0 ? "good" : late ? "bad" : "wait"}>{due <= 0 ? "Paid" : Number(bill.paid) > 0 ? `${money(due)} left` : dueText(bill.dueDate, today()) || "To pay"}</small></strong></div>
      <p>{bill.items}{Number(bill.other) > 0 && `, and ${money(bill.other)} delivery`}</p>
      <div className="xm-links">{due > 0 && <button type="button" className="xm-link" data-go onClick={() => onPay(menu.suppliers.find(row => row.id === bill.supplierId) || { id: bill.supplierId, name: bill.supplierName, due }, bill)}>Pay</button>}{bill.fileName && <button type="button" className="xm-link" disabled={open.isPending} onClick={() => open.mutate(bill)}><FileTextIcon weight="bold" aria-hidden="true" />See the bill</button>}{bill.untouched && Number(bill.paid) === 0 && <Undo locationId={locationId} label="Undo" question={`Take these ${bill.packs} packs back out of stock, and remove this bill and its expense?`} run={() => undoStockBill(locationId, bill.id)} />}</div></li>; })}</ul></>;
}
Bills.propTypes = { menu: whole, locationId: id, onAdd: action, onPay: action };

function Suppliers({ menu, locationId, onAdd, onEdit, onPay, onStock }) {
  const names = Object.fromEntries(METHODS), overdue = menu.suppliers.reduce((sum, row) => sum + Number(row.overdue), 0);
  return <><div className="xm-line"><p>{overdue > 0 ? <b data-tone="bad">{money(overdue)} is overdue.</b> : "Who you buy from, and what you still owe them."}</p><button type="button" onClick={onAdd}><PlusIcon weight="bold" aria-hidden="true" />New supplier</button></div>
    {!menu.suppliers.length && <p className="xm-none"><b>No suppliers yet</b>Add the first one here, or they come with your Excel sheet.</p>}
    <ul className="xm-cards">{menu.suppliers.map(row => <li key={row.id}><div className="xm-row"><i aria-hidden="true">{row.name.trim()[0]?.toUpperCase()}</i><span><b>{row.name}</b><small>{[row.brands, `${row.items} ${Number(row.items) === 1 ? "item" : "items"}`].filter(Boolean).join(", ")}</small></span><strong>{Number(row.due) > 0 ? money(row.due) : Number(row.billed) > 0 ? "All paid" : ""}{Number(row.due) > 0 && <small data-tone={Number(row.overdue) > 0 ? "bad" : "wait"}>{dueText(row.nextDue, today()) || "to pay"}</small>}</strong></div>
      <div className="xm-links">{Number(row.due) > 0 && <button type="button" className="xm-link" data-go onClick={() => onPay(row)}>Pay</button>}<a className="xm-link" href={`tel:${row.phone}`}><PhoneIcon weight="fill" aria-hidden="true" />Call</a>{Number(row.items) > 0 && <button type="button" className="xm-link" onClick={() => onStock(row.id)}>Add stock</button>}<button type="button" className="xm-link" onClick={() => onEdit(row)}>Edit</button></div></li>)}</ul>
    {menu.payments.length > 0 && <section className="xm-group"><h3>Payments<small>{menu.payments.length}</small></h3><ul className="xm-cards">{menu.payments.map(row => <li key={row.id} data-undone={row.undone || undefined}><div className="xm-row"><span><b>{row.supplierName}</b><small>{[day(row.paidOn), names[row.method], row.reference].filter(Boolean).join(", ")}</small></span><strong>{money(row.amount)}{row.undone && <small>Undone</small>}</strong></div>
      <p>For {row.bills}</p>{!row.undone && <div className="xm-links"><Undo locationId={locationId} label="Undo" question={`Remove this ${money(row.amount)} payment? You'll owe it again.`} run={() => undoSupplierPayment(locationId, row.id)} /></div>}</li>)}</ul></section>}</>;
}
Suppliers.propTypes = { menu: whole, locationId: id, onAdd: action, onEdit: action, onPay: action, onStock: action };

function Copy({ menu, locationId, onClose }) {
  const client = useQueryClient(), copy = useMutation({ mutationFn: from => copyExclusiveMenu(locationId, from), onSuccess: async done => { await client.invalidateQueries({ queryKey: ["exclusive-menu", locationId] }); toast.success(done.added ? `${done.added} ${done.added === 1 ? "item" : "items"} copied. They're hidden until you check them.` : "Everything there is already here"); onClose(); } });
  return <Sheet title="Copy from another food court" note="Same items, prices, shares and suppliers. They come without stock, and stay hidden until you show them." onClose={onClose} busy={copy.isPending}><div className="xm-body"><ul className="xm-pickplace">{menu.others.map(place => <li key={place.id}><button type="button" disabled={copy.isPending} onClick={() => copy.mutate(place.id)}><b>{place.name}</b><small>{copy.isPending && copy.variables === place.id ? "Copying…" : `${place.items} ${Number(place.items) === 1 ? "item" : "items"}`}</small></button></li>)}</ul>{copy.isError && <p role="alert" className="xm-wrong">{exclusiveError(copy.error, "They weren't copied. Try again.")}</p>}</div></Sheet>;
}
Copy.propTypes = { menu: whole, locationId: id, onClose: action };
