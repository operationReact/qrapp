import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import PropTypes from "prop-types";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardTextIcon, MagnifyingGlassIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { useLocation } from "@/context/LocationContext";
import { rupees } from "@/lib/expenseBills";
import { profitOn } from "@/lib/itemCosts";
import { atLocation, packText, priceWithoutGst } from "@/lib/mrpProduct";
import { getCatalogProducts, getCatalogSummary, getMrpSetup } from "@/services/mrp-product-service";
import { getMrpProductCategories } from "@/services/category-service";
import { PackPhotoAi } from "@/components/mrp/PackPhotoAi";
import { ProductForm } from "@/components/mrp/ProductForm";
import { ProductThumb } from "@/components/mrp/ProductPhoto";
import { ProductSheet } from "@/components/mrp/ProductSheet";
import MrpMarginEngine from "@/components/mrp/MrpMarginEngine";
import { StockCount } from "@/components/mrp/StockCount";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/mrp-compact.css";

export const Route = createFileRoute("/admin/(menu)/mrp-product")({ component: ProductCatalogPage });

function ProductCatalogPage() {
  const { availableLocations = [], activeLocationId } = useLocation();
  const location = availableLocations.find(entry => String(entry.id) === String(activeLocationId));
  if (!activeLocationId) return <main className="kh kh-page"><p className="kh-empty"><b>Choose a location</b>Stock and prices are kept for each location.</p></main>;
  return <Products key={activeLocationId} locationId={String(activeLocationId)} locationName={location?.name || "this location"} />;
}

const VIEWS = [["all", "All"], ["out", "Out of stock"], ["low", "Running low"], ["off", "Turned off"]];
const NEW = { view: "all", category: "", sortBy: "name", search: "", page: 0 };

function Products({ locationId, locationName }) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState(NEW);
  const [tab, setTab] = useState("products");
  const [screen, setScreen] = useState(null); // null | { name: "view" | "edit" | "add" | "ai" | "count", id? }
  const narrow = patch => setFilter(current => ({ ...current, page: 0, ...patch }));
  const products = useQuery({
    queryKey: ["mrp-products", locationId, filter],
    queryFn: () => getCatalogProducts(locationId, true, {
      search: filter.search.trim() || undefined, stockStatus: ["out", "low"].includes(filter.view) ? filter.view : "all", active: filter.view === "off" ? false : undefined,
      category: filter.category || undefined, categoryName: filter.category || undefined, sortBy: filter.sortBy, page: filter.page, size: 30,
    }),
    placeholderData: keepPreviousData,
  });
  const summary = useQuery({ queryKey: ["mrp-product-summary", locationId], queryFn: () => getCatalogSummary(locationId) });
  const categories = useQuery({ queryKey: ["mrp-product-category-options", locationId], queryFn: () => getMrpProductCategories(locationId) });
  const setup = useQuery({ queryKey: ["mrp-setup", locationId], queryFn: () => getMrpSetup(locationId) }), shared = setup.data?.operatingModel === "OPERATOR_MANAGED";
  const names = [...new Set([...(categories.data || []).map(category => category.name), ...(products.data?.content || []).map(product => product.categoryName)])].filter(Boolean).sort((a, b) => a.localeCompare(b));
  const rows = (products.data?.content || []).map(product => atLocation(product, locationId)), pages = products.data?.totalPages ?? 1;
  const counts = { all: summary.data?.totalProducts, out: summary.data?.outOfStockProducts, low: summary.data?.lowStockProducts };
  // Keep the opened product on screen even when a change moves it out of the current list.
  const [held, setHeld] = useState(null);
  const chosen = screen?.id ? rows.find(product => product.id === screen.id) || held : null;
  const open = (name, product) => { setHeld(product || null); setScreen({ name, id: product?.id }); };
  const refresh = () => ["mrp-products", "mrp-stock-history", "mrp-product-summary", "mrp-product-category-options", "mrp-setup", "mrp-batches"].forEach(key => queryClient.invalidateQueries({ queryKey: [key] }));
  const close = () => setScreen(null), filtered = filter.view !== "all" || filter.category || filter.search;

  return <main className="kh kh-page mx mx-page">
    <nav className="kh-tabs mrpe-tabs" aria-label="MRP products workspace">{[["products","Products"],["purchases","Purchases"],["gst","GST"],["margin","Profit"],["rules","Operator’s share"],["accounting","For your CA"]].map(([key,label])=><button key={key} type="button" aria-selected={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</nav>
    {tab!=="products"?<MrpMarginEngine locationId={locationId} tab={tab}/>:<>
    <div className="kh-dock iv-dock">
      <button type="button" className="kh-scan" onClick={() => open("add")}><PlusIcon weight="bold" />Add product</button>
      <button type="button" onClick={() => open("count")}><ClipboardTextIcon />Count stock</button>
    </div>
    <section>
      <div className="as-chips" role="group" aria-label="Show">{VIEWS.map(([key, label]) => <button key={key} type="button" className="kh-cat" aria-pressed={filter.view === key} onClick={() => narrow({ view: key })}>{label}{counts[key] != null && <b>{counts[key]}</b>}</button>)}</div>
      <div className="kh-search"><MagnifyingGlassIcon /><input type="text" aria-label="Search products" placeholder="Product, brand or pack size" value={filter.search} onChange={e => narrow({ search: e.target.value })} />{filter.search && <button type="button" aria-label="Clear search" onClick={() => narrow({ search: "" })}><XIcon /></button>}</div>
      <div className="as-filters">
        <select aria-label="Category" value={filter.category} onChange={e => narrow({ category: e.target.value })}><option value="">All categories</option>{names.map(name => <option key={name}>{name}</option>)}</select>
        <select aria-label="Sort by" value={filter.sortBy} onChange={e => narrow({ sortBy: e.target.value })}><option value="name">Name, A to Z</option><option value="stock">Least stock first</option><option value="mrp">Lowest price first</option><option value="updated">Changed recently</option></select>
      </div>
      {products.isLoading && <p className="kh-empty" role="status">Loading…</p>}
      {products.isError && <p className="kh-empty" role="alert"><b>Products couldn't be loaded</b><button type="button" className="kh-link" onClick={() => products.refetch()}>Try again</button></p>}
      {products.isSuccess && !rows.length && <p className="kh-empty">{filtered ? <><b>No products match</b><button type="button" className="kh-link" onClick={() => setFilter(NEW)}>Show all products</button></> : <><b>No products yet</b>Add the packed snacks and drinks you sell at {locationName}.</>}</p>}
      {rows.length > 0 && <ul className="as-cards" style={{ marginTop: 14 }}>{rows.map(product => <li key={product.id}><Row product={product} shared={shared} onOpen={() => open("view", product)} /></li>)}</ul>}
      {pages > 1 && <div className="iv-pages"><button type="button" className="kh-btn" disabled={filter.page === 0} onClick={() => setFilter(f => ({ ...f, page: f.page - 1 }))}>Back</button><span>Page {filter.page + 1} of {pages}</span><button type="button" className="kh-btn" disabled={filter.page + 1 >= pages} onClick={() => setFilter(f => ({ ...f, page: f.page + 1 }))}>Next</button></div>}
      {summary.data?.averageProfitMarginPercent != null && <p className="kh-note" style={{ marginTop: 14 }}>About {Math.round(Number(summary.data.averageProfitMarginPercent))}% on average before GST, only for products with a cost. The Profit tab shows what you really earned.</p>}
      <Link to="/admin/mrp-categories" className="kh-link">Edit categories and their pictures</Link>
    </section>
    {screen?.name === "add" && <ProductForm locationId={locationId} categories={names} onSaved={() => { refresh(); close(); }} onClose={close} />}
    {screen?.name === "count" && <StockCount locationId={locationId} onChanged={refresh} onClose={close} />}
    {screen?.name === "view" && chosen && <ProductSheet product={chosen} locationId={locationId} locationName={locationName} onEdit={() => open("edit", chosen)} onAi={() => open("ai", chosen)} onChanged={saved => { if (saved?.id === chosen.id) setHeld(atLocation(saved, locationId)); refresh(); }} onClose={close} />}
    {screen?.name === "edit" && chosen && <ProductForm product={chosen} locationId={locationId} categories={names} onSaved={() => { refresh(); close(); }} onClose={close} />}
    {screen?.name === "ai" && chosen && <PackPhotoAi product={chosen} onChanged={refresh} onClose={close} />}
    </>}
  </main>;
}
Products.propTypes = { locationId: PropTypes.string.isRequired, locationName: PropTypes.string.isRequired };

function Row({ product, shared, onOpen }) {
  const profit = profitOn(priceWithoutGst(product), Number(product.costPrice) > 0 ? product.costPrice : ""), hidden = !product.active ? "Turned off" : product.assignment?.visible === false ? "Hidden" : null;
  return <button type="button" className="kh-row as-wrap" onClick={onOpen}>
    <ProductThumb product={product} />
    <span className="kh-main"><span className="kh-name">{product.name}</span><span className="kh-sub">{[packText(product), profit ? `${Math.abs(profit.percent)}% ${profit.amount < 0 ? "loss" : "profit"}` : "Cost not set", shared && (product.operatorSharePercent == null ? "operator’s share not set" : `operator gets ${Number(product.operatorSharePercent)}%`)].filter(Boolean).join(", ")}</span></span>
    <span className="kh-end"><span className="kh-amount">{rupees(product.mrp)}</span><span><span className={`as-tag ${hidden ? "" : product.stock.tone}`}>{hidden || (product.quantity > 0 ? `${product.quantity} left` : product.stock.label)}</span></span></span>
  </button>;
}
Row.propTypes = { product: PropTypes.object.isRequired, shared: PropTypes.bool, onOpen: PropTypes.func.isRequired };
