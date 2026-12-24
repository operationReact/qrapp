import BackLink from "@/components/shared/BackLink";
import { createFileRoute, Link, useLocation as useRouterLocation } from "@tanstack/react-router";
import { ArrowLeftIcon, MagnifyingGlassIcon, ShoppingCartSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { retailMenuOptions } from "@/query/options/menu";
import { useLocation } from "@/context/LocationContext";
import { useCart } from "@/context/CartContext";
import { LocationSelector } from "@/components/LocationSelector";
import RetailProductCard from "@/components/RetailProductCard";
import "@/styles/retail-storefront.css";
import "@/styles/customer-storefront.css";
import { getCategories } from "@/services/category-service";
import { getCatalogProducts } from "@/services/mrp-product-service";

export const Route = createFileRoute("/essentials")({
  component: EssentialsPage,
});

const categoryNames = [
  ["All", "all"],
  ["Biscuits", "biscuits"],
  ["Chips", "chips"],
  ["Chocolates", "chocolates"],
  ["Drinks", "drinks"],
  ["Snacks", "snacks"],
  ["Confectionery", "confectionery"],
  ["Personal Care", "personal care"],
  ["Others", "other"],
];

function EssentialsPage() {
  const { activeLocationId } = useLocation();
  const { hash } = useRouterLocation();
  const { cart, openDrawer, getTotal } = useCart();
  const totalItems=cart.reduce((sum,line)=>sum+Number(line.quantity||0),0);
  const [search, setSearch] = useState("");
  const hashCategory = (() => {
    try {
      const key=decodeURIComponent(hash.replace(/^#/, "")).trim().toLowerCase();
      return key==="packaged drinks"?"drinks":key;
    } catch {
      return "";
    }
  })();
  const [pickedCategory, setPickedCategory] = useState(hashCategory || "all");
  const [syncedHash, setSyncedHash] = useState(hashCategory);
  if (syncedHash !== hashCategory) {
    setSyncedHash(hashCategory);
    setPickedCategory(hashCategory || "all");
  }
  const catalogQuery = useQuery({
    queryKey: ["public-mrp-products", activeLocationId],
    queryFn: () => getCatalogProducts(activeLocationId),
    enabled: Boolean(activeLocationId),
    staleTime: 1000 * 15,
    refetchOnWindowFocus: true,
  });
  const categoriesQuery = useQuery({
    queryKey: ["essentials-categories", activeLocationId],
    queryFn: () => getCategories(activeLocationId),
    enabled: Boolean(activeLocationId),
    staleTime: 1000 * 60,
    refetchOnWindowFocus: true,
  });
  const legacyMenuQuery = useQuery(retailMenuOptions(activeLocationId));
  const products = catalogQuery.data?.length
    ? catalogQuery.data.map((product) => ({
        ...product,
        recommendationCatalogOnly: true,
        price: product.sellingPrice ?? product.mrp,
        available: product.available !== false,
        category: { name: product.categoryName || "Uncategorized" },
        stockStatus: product.availableQuantity == null
            ? "IN_STOCK"
            : product.availableQuantity <= 0
                ? "OUT_OF_STOCK"
                : product.availableQuantity <= (product.lowStockThreshold ?? 0)
                    ? "LOW_STOCK"
                    : "IN_STOCK",
      }))
      : legacyMenuQuery.data || [];
  const isLoading = catalogQuery.isLoading || (!catalogQuery.data && legacyMenuQuery.isLoading);
  const catalogueProducts = catalogQuery.data || [];
  const dynamicCategoryNames = Array.from(new Set(
      catalogueProducts.map((product) => product.categoryName?.trim()).filter(Boolean),
  )).filter((name) => !categoryNames.some(([, value]) => value === name.toLowerCase()));
  const adminCategories = categoriesQuery.data || [];
  const productCategoryKeys = new Set(
      catalogueProducts.map((product) => product.categoryName?.trim().toLowerCase()).filter(Boolean),
  );
  const adminCategoryNames = adminCategories
      .map((category) => category.name?.trim())
      .filter(Boolean)
      .filter((name) => productCategoryKeys.has(name.toLowerCase()))
      .filter((name) => !categoryNames.some(([, value]) => value === name.toLowerCase()));
  const availableCategoryKeys = new Set(
      products.map((product) => (product.category?.name || "").trim().toLowerCase()).filter(Boolean),
  );
  const categoryHasItems = (value) => value === "all"
      || availableCategoryKeys.has(value)
      || (value === "drinks" && availableCategoryKeys.has("packaged drinks"));
  const visibleCategoryNames = Array.from(new Map([
    ...categoryNames,
    ...adminCategoryNames.map((name) => [name, name.toLowerCase()]),
    ...dynamicCategoryNames.map((name) => [name, name.toLowerCase()]),
    ...Array.from(availableCategoryKeys).filter(key=>!categoryNames.some(([,value])=>value===key) && !adminCategoryNames.some(name=>name.toLowerCase()===key) && !dynamicCategoryNames.some(name=>name.toLowerCase()===key)).map(key=>[products.find(product=>product.category?.name?.trim().toLowerCase()===key)?.category.name||key,key]),
  ].filter(([, value]) => categoryHasItems(value) && !(value==="packaged drinks" && categoryHasItems("drinks"))).map(([label,value])=>[value,[label,value]])).values());
  const selectedCategory = pickedCategory === "all" || visibleCategoryNames.some(([, value]) => value === pickedCategory)
      ? pickedCategory
      : "all";

  const filteredProducts = products.filter((item) => {
    const haystack = [item.name, item.barcode, item.category?.name].filter(Boolean).join(" ").toLowerCase();
    const itemCategory = (item.category?.name || "").trim().toLowerCase();
    const categoryMatches = selectedCategory === "all"
        || itemCategory === selectedCategory
        || (selectedCategory === "drinks" && itemCategory === "packaged drinks");
    return (
        (!search.trim() || haystack.includes(search.trim().toLowerCase())) &&
        categoryMatches
    );
  });

  return (
    <div className="bb-retail-page bb-storefront">
      <header className="bb-retail-header">
        <div className="bb-retail-header-inner">
          <BackLink to="/" aria-label="Back to home" className="bb-retail-back"><ArrowLeftIcon size={21}/></BackLink>
          <div className="bb-retail-heading"><h1>Snacks &amp; More</h1><LocationSelector className="max-w-[220px] text-xs"/></div>
          <button type="button" onClick={openDrawer} aria-label={`Open cart, ${totalItems} items, ₹${getTotal().toFixed(2)}`} className="bb-retail-desktop-cart"><ShoppingCartSimpleIcon size={21}/><span>{totalItems}<span className="bb-retail-cart-total"> · ₹{getTotal().toFixed(2)}</span></span></button>
        </div>
      </header>
      <main className="bb-retail-main">
        <label className="bb-retail-search"><MagnifyingGlassIcon size={19}/><input type="search" aria-label="Search snacks and drinks" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search snacks, drinks, biscuits"/></label>
        <section aria-label="Shop by category" className="bb-retail-tabs">
          {visibleCategoryNames.map(([label,value])=><button key={value} type="button" aria-pressed={selectedCategory===value} onClick={()=>setPickedCategory(value)}>{label}</button>)}
        </section>
        <section aria-label="Available products">
          <div className="bb-retail-section-heading"><h2>{search.trim()?"Search results":selectedCategory==="all"?"Shop all products":visibleCategoryNames.find(([,value])=>value===selectedCategory)?.[0]}</h2><span>{filteredProducts.length} {filteredProducts.length===1?"item":"items"}</span></div>
          {isLoading ? <p role="status" className="bb-retail-empty">Loading snacks &amp; more...</p> : filteredProducts.length ? <div className={`bb-retail-grid${filteredProducts.length===1?" is-single":""}`}>{filteredProducts.map(item=><RetailProductCard key={item.id} item={item}/>)}</div> : <div className="bb-retail-empty"><p>No products match your selection.</p><button type="button" onClick={()=>{setSearch("");setPickedCategory("all");}}>View all products</button></div>}
        </section>
      </main>

    </div>
  );
}
