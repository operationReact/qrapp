import FastImage from "@/components/shared/FastImage";
import PropTypes from "prop-types";
import { useState } from "react";
import { MinusIcon, PlusIcon, ShoppingBagIcon } from "@phosphor-icons/react";
import { useCart } from "@/context/CartContext";
import { baseURL } from "@/services";
import { formatCurrency } from "@/lib/utils";
import { essentialsProductAsset } from "@/lib/essentialsAssets";
import { productArtwork } from "@/lib/storefrontExperience";
import { artworkDataUri } from "@/lib/storefrontArtwork";
import ProductDetailDialog from "@/components/ProductDetailDialog";

function imageUrl(item) {
  if (typeof item.imageUrl !== "string" || !item.imageUrl.trim()) return null;
  const value=item.imageUrl.trim();
  return /^https?:\/\//i.test(value) ? value : baseURL.replace(/\/$/,"")+"/"+value.replace(/^\//,"");
}

function RetailProductMedia({ item, sources, failed, onFail }) {
  const current = sources.find(source=>!failed.includes(source.url));
  return <div className="bb-retail-media">
    {current ? <FastImage key={current.url} src={current.url} alt={current.artwork ? "Representative product artwork" : item.name} loading="lazy" decoding="async" onError={()=>onFail(current.url)}/> : <div className="bb-retail-no-image"><ShoppingBagIcon size={30} weight="thin"/><span>Photo unavailable</span></div>}
    {current?.artwork && <span className="bb-retail-art-label">ART</span>}
    {typeof item.isVeg==="boolean" && <span role="img" aria-label={item.isVeg?"Veg":"Non veg"} className={"bb-retail-diet "+(item.isVeg?"is-veg":"is-nonveg")}><i/></span>}
  </div>;
}

export default function RetailProductCard({ item }) {
  const { cart, addItem, decreaseItem } = useCart();
  const [detailOpen,setDetailOpen]=useState(false);
  const [failed,setFailed]=useState([]);
  const quantity=cart.filter(entry=>String(entry.id)===String(item.id)).reduce((sum,entry)=>sum+Number(entry.quantity||0),0);
  const supplied=essentialsProductAsset(item.name);
  const art=artworkDataUri(productArtwork(item));
  const sources=[{url:imageUrl(item),artwork:false},{url:supplied,artwork:true},{url:art,artwork:true}].filter(source=>source.url);
  const current=sources.find(source=>!failed.includes(source.url));
  const stockStatus=item.stockStatus || (item.available===false?"OUT_OF_STOCK":"IN_STOCK");
  const outOfStock=stockStatus==="OUT_OF_STOCK" || item.available===false;
  const cap=item.availableQuantity==null?Infinity:Number(item.availableQuantity);
  const canAdd=!outOfStock && quantity<cap;
  const add=()=>{if(canAdd)addItem(item);};

  return <article className="bb-retail-product">
    <button type="button" onClick={()=>setDetailOpen(true)} aria-label={`View ${item.name} details`} className="bb-retail-product-image-button">
      <RetailProductMedia item={item} sources={sources} failed={failed} onFail={url=>setFailed(previous=>[...previous,url])}/>
    </button>
    <div className="bb-retail-product-body">
      {item.exclusive && <span className="bb-retail-exclusive">Only at Bro &amp; Bro</span>}
      <button type="button" className="bb-retail-product-title" onClick={()=>setDetailOpen(true)}><h3>{item.name}</h3></button>
      <div className="bb-retail-product-actions">
        <strong>{formatCurrency(item.price)}</strong>
        {quantity>0 ? <div className="bb-retail-stepper">
          <button type="button" aria-label={`Remove one ${item.name}`} onClick={()=>decreaseItem(item)}><MinusIcon weight="bold" size={13}/></button>
          <span>{quantity}</span>
          <button type="button" disabled={!canAdd} aria-label={`Add one more ${item.name}`} onClick={add}><PlusIcon weight="bold" size={13}/></button>
        </div> : <button type="button" className="bb-retail-add" aria-label={`Add ${item.name} to cart`} disabled={!canAdd} onClick={add}>{outOfStock?"Sold out":<><PlusIcon size={13} weight="bold"/> Add</>}</button>}
      </div>
    </div>
    <ProductDetailDialog item={item} imageSrc={current?.url} representativeImage={current?.artwork} open={detailOpen} onOpenChange={setDetailOpen} outOfStock={outOfStock}/>
  </article>;
}
RetailProductCard.propTypes={item:PropTypes.object.isRequired};
