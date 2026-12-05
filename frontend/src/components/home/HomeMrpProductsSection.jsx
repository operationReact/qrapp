import { useMemo, useState } from "react";
import { ArrowRightIcon, ShoppingBagIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { baseURL } from "@/services";
import { getCategories, getProductCategoryImages } from "@/services/category-service";
import { getCatalogProducts } from "@/services/mrp-product-service";
import { getCategoryVideoSrc } from "@/lib/categoryVideos";

function resolveImageUrl(url) {
  if (!url) return null;
  return url.startsWith("http") ? url : `${baseURL}${url}`;
}

function RetailCategoryTile({ category }) {
  const [failed,setFailed]=useState(false);
  return <Link to="/essentials" hash={category.routeKey || category.key} className="bb-retail-tile" aria-label={`Shop ${category.label}, ${category.count} products`}>
    <div className="bb-retail-art">
      {category.image && !failed ? <img src={category.image} alt="" loading="lazy" onError={()=>setFailed(true)}/> :
        category.video && !failed ? <video src={category.video} preload="metadata" muted playsInline aria-hidden="true" onError={()=>setFailed(true)}/> :
        <ShoppingBagIcon size={30} weight="duotone" aria-hidden="true"/>}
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
    const categoryVideos = new Map(
      productCategoryImages
        .filter((category) => category.name && category.videoKey)
        .map((category) => [category.name.trim().toLowerCase(), getCategoryVideoSrc(category.videoKey)]),
    );
    const grouped = new Map();
    products.forEach((product) => {
      const name = product.categoryName?.trim();
      if (!name) return;
      const key = name.toLowerCase();
      const current = grouped.get(key) || { key, label: name, count: 0, image: null };
      current.count += 1;
      current.image = current.image || resolveImageUrl(product.imageUrl);
      grouped.set(key, current);
    });
    return Array.from(grouped.values()).map((category) => ({
      ...category,
      image: categoryImages.get(category.key) || category.image,
      video: categoryVideos.get(category.key) || null,
    }));
  }, [backendCategories, productCategoryImages, products]);

  return (
    <section className="bb-retail-section" data-category-count={categories.length} aria-labelledby="home-mrp-products-heading">
      <div className="bb-retail-header">
        <div className="bb-retail-title"><span className="bb-retail-symbol"><ShoppingBagIcon size={22} weight="bold"/></span>
          <div><h2 id="home-mrp-products-heading">Snacks &amp; More</h2><p>Everyday favourites, at Bro &amp; Bro</p></div>
        </div>
        <Link to="/essentials" className="bb-retail-shop">Shop Now <ArrowRightIcon size={14}/></Link>
      </div>
      {categories.length > 0 && <div className="bb-retail-rail" role="region" aria-label="Snacks & More categories" tabIndex={0}>
        {categories.map(category=><RetailCategoryTile key={category.key} category={category}/>)}
      </div>}
    </section>
  );
}
