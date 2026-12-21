import { useMemo } from "react";
import { CaretRightIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { baseURL } from "@/services";
import { getCategories, getProductCategoryImages } from "@/services/category-service";
import { getCatalogProducts } from "@/services/mrp-product-service";
import { resolveCategoryIcon, getCategoryIconSrc } from "@/lib/categoryIconResolver";
import { retailMenuOptions } from "@/query/options/menu";

function resolveImageUrl(url) {
  if (!url) return null;
  return url.startsWith("http") ? url : `${baseURL}${url}`;
}

function fallbackArt(label) {
  if (/biscuit|cookie|cracker/i.test(label)) return getCategoryIconSrc("bakery");
  if (/chip|munch|crisp/i.test(label)) return getCategoryIconSrc("snacks");
  if (/chocolate|confectionery|candy/i.test(label)) return getCategoryIconSrc("dessert");
  return resolveCategoryIcon(label).src;
}

function RetailCategoryTile({ category }) {
  const fallback = fallbackArt(category.label);
  return <Link to="/essentials" hash={category.routeKey || category.key} className={`bb-retail-tile${category.retailArtwork ? " bb-retail-tile--artwork" : ""}`} aria-label={`Shop ${category.label}, ${category.count} products`}>
    <div className="bb-retail-art">
      <img src={category.image || fallback} alt="" loading="lazy" decoding="async" onError={event=>{if(event.currentTarget.getAttribute("src")!==fallback)event.currentTarget.src=fallback;}} />
    </div>
    <span>{category.label}</span>
  </Link>;
}

export default function HomeMrpProductsSection({ locationId }) {
  const { data: products = [] } = useQuery({
    queryKey: ["home-mrp-products", locationId],
    queryFn: () => getCatalogProducts(locationId),
    enabled: Boolean(locationId),
    staleTime: 1000 * 30,
  });
  const { data: legacyProducts = [] } = useQuery(retailMenuOptions(locationId));
  const { data: backendCategories = [] } = useQuery({
    queryKey: ["home-product-categories", locationId],
    queryFn: () => getCategories(locationId),
    enabled: Boolean(locationId),
    staleTime: 1000 * 60,
  });
  const { data: productCategoryImages = [] } = useQuery({
    queryKey: ["home-product-category-images", locationId],
    queryFn: () => getProductCategoryImages(locationId),
    enabled: Boolean(locationId),
    staleTime: 1000 * 60,
  });
  const categories = useMemo(() => {
    const categoryImages = new Map(
      backendCategories
        .filter((category) => category.name)
        .map((category) => [category.name.trim().toLowerCase(), resolveImageUrl(category.imageUrl)]),
    );
    productCategoryImages
      .filter((category) => category.name && category.imageUrl)
      .forEach((category) => categoryImages.set(category.name.trim().toLowerCase(), resolveImageUrl(category.imageUrl)));
    const retailArtwork = new Map(productCategoryImages
      .filter(category => category.name && category.imageUrl)
      .map(category => [category.name.trim().toLowerCase(), resolveImageUrl(category.imageUrl)]));
    const grouped = new Map();
    // Match the retail page's catalogue-first, legacy-menu fallback.
    const source = products.length ? products : legacyProducts;
    source.forEach(product => {
      if ([false,"false",0,"0"].includes(product.available) || product.stockStatus==="OUT_OF_STOCK" || (product.availableQuantity!=null && Number(product.availableQuantity)<=0)) return;
      const name = (product.categoryName || product.category?.name || "").trim();
      if (!name) return;
      const rawKey = name.toLowerCase();
      const key = rawKey==="packaged drinks" ? "drinks" : rawKey;
      const current = grouped.get(key) || { key, label: key==="drinks"?"Drinks":name, count: 0, image: null };
      current.count += 1;
      current.retailArtwork = current.retailArtwork || retailArtwork.get(rawKey);
      current.image = current.image || categoryImages.get(rawKey) || resolveImageUrl(product.imageUrl);
      grouped.set(key, current);
    });
    return Array.from(grouped.values()).map(category=>({...category,retailArtwork:retailArtwork.get(category.key)||category.retailArtwork,image:retailArtwork.get(category.key)||category.retailArtwork||categoryImages.get(category.key)||category.image}));
  }, [backendCategories, productCategoryImages, products, legacyProducts]);

  if (!categories.length) return null;
  return (
    <section className="bb-retail-section" data-category-count={categories.length} aria-labelledby="home-mrp-products-heading">
      <div className="bb-retail-header">
        <div className="bb-retail-title"><div><h2 id="home-mrp-products-heading">Snacks &amp; More</h2><p>Grab-and-go essentials</p></div></div>
        <Link to="/essentials" className="bb-retail-shop">View All <CaretRightIcon size={14}/></Link>
      </div>
      {categories.length > 0 && <div className="bb-retail-rail" role="region" aria-label="Snacks & More categories" tabIndex={0}>
        {categories.map(category=><RetailCategoryTile key={category.key} category={category}/>)}
      </div>}
    </section>
  );
}
