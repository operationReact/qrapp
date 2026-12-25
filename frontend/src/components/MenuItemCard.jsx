import FastImage from "@/components/shared/FastImage";
import { useEffect, useRef, useState } from "react";
import { foodIllustration } from "@/lib/storefrontExperience";
import { useLocation } from "@tanstack/react-router";
import { useCart } from "../context/CartContext";
import PropTypes from "prop-types";
import { baseURL } from "../services";

import {
  ProhibitIcon,
  ClockIcon,
  CalendarCheckIcon,
  BowlFoodIcon,
} from "@phosphor-icons/react";
import { cn, formatCurrency } from "@/lib/utils";
import QuantitySelector from "./QuantitySelector";
import CustomerPreOrderDialog from "./CustomerPreOrderDialog";
import ProductDetailDialog from "./ProductDetailDialog";
import { useAddonItemIds } from "@/hooks/useItemAddons";

function animateCartFlight(card) {
  if (!card || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const source=card.querySelector(":scope > button > img, :scope > button > .bb-live-fallback");
  const targets=Array.from(document.querySelectorAll(".bb-customer-cart,.bb-store-desktop-cart"));
  const target=targets.find(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&r.bottom>0&&r.top<window.innerHeight;});
  if(!source||!target||typeof source.animate!=="function")return;
  const a=source.getBoundingClientRect(),b=target.getBoundingClientRect();
  if(!a.width||!a.height)return;
  const clone=source.cloneNode(true);
  clone.classList.add("bb-live-flight");
  clone.setAttribute("aria-hidden","true");
  Object.assign(clone.style,{position:"fixed",inset:"auto",left:a.left+"px",top:a.top+"px",width:a.width+"px",height:a.height+"px",margin:"0",pointerEvents:"none"});
  document.body.appendChild(clone);
  const x=b.left+b.width/2-a.left-a.width/2,y=b.top+b.height/2-a.top-a.height/2;
  const flight=clone.animate([{transform:"translate(0,0) scale(1)",opacity:.95},{transform:`translate(${x*.5}px,${y*.35-30}px) scale(.72)`,opacity:.95},{transform:`translate(${x}px,${y}px) scale(.18)`,opacity:.15}],{duration:480,easing:"cubic-bezier(.2,.7,.3,1)"});
  flight.onfinish=()=>{clone.remove();target.animate([{scale:1},{scale:1.06},{scale:1}],{duration:200});};
  flight.oncancel=()=>clone.remove();
}
import { isPreOrderOnly } from "@/lib/preOrderFlow";

export default function MenuItemCard({
  item,
  overrideUnavailable = false,
  unavailableLabel,
  compact = false,
  horizontal = false,
  onRequestLocation,
}) {
  const { cart, addItem, decreaseItem } = useCart();
  const { pathname } = useLocation();
  const cardRef=useRef(null);
  const storefront=pathname==="/" && compact;
  const illustration=foodIllustration(item);
  const [imgError, setImgError] = useState(false);
  const [preOrderOpen, setPreOrderOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);

  const preOrderOnly = isPreOrderOnly(item);

  const qty = onRequestLocation ? 0 : cart
    .filter((i) => String(i.id) === String(item.id))
    .reduce((sum, i) => sum + i.quantity, 0);
  const { data: addonItemIds } = useAddonItemIds();
  const hasAddons = addonItemIds?.includes(Number(item.id)) ?? false;

  const availableRaw = item.available;
  const isAvailable =
    availableRaw === undefined ||
    availableRaw === null ||
    availableRaw === true ||
    availableRaw === "true" ||
    availableRaw === 1 ||
    availableRaw === "1";

  const isUnavailable =
    overrideUnavailable || !isAvailable || item.stockStatus === "OUT_OF_STOCK";

  const isTimegated = overrideUnavailable && !!unavailableLabel;
  const overlayText = isTimegated ? unavailableLabel : "Out of Stock";
  const bottomLabel = isTimegated ? unavailableLabel : "Unavailable";

  const computeImageSrc = (url) => {
    if (!url) return null;
    if (url.startsWith("http")) return url;
    return `${baseURL}${url}`;
  };

  const imageSrc = computeImageSrc(item.imageUrl);
  useEffect(() => setImgError(false), [imageSrc]);

  const veg =
    item.isVeg === true ||
    item.isVeg === "true" ||
    item.isVeg === 1 ||
    item.isVeg === "1";

  return (
    <>
      <article ref={cardRef}
        className={cn(
          "group h-full overflow-hidden rounded-xl border border-border bg-card transition-opacity md:rounded-2xl",
          compact && "customer-menu-card",
          horizontal && "customer-menu-card-horizontal",
          isUnavailable && "opacity-70",
          preOrderOnly &&
            !isUnavailable &&
            "cursor-pointer ring-0 border-primary/20 hover:border-primary/30 transition-all",
        )}
        onClick={
          preOrderOnly && !isUnavailable
            ? () => onRequestLocation ? onRequestLocation() : setPreOrderOpen(true)
            : undefined
        }
      >
        <button
          type="button"
          onClick={() => {
            if (!preOrderOnly) {
              if (onRequestLocation) onRequestLocation();
              else setDetailOpen(true);
            }
          }}
          aria-label={preOrderOnly ? undefined : `View ${item.name} details`}
          aria-description={storefront && (!imageSrc || imgError) ? "Product photo unavailable." : undefined}
          className={cn(
            "relative block aspect-[1.45] w-full text-left md:aspect-[4/3]",
            !preOrderOnly && "cursor-pointer",
          )}
        >
          {imageSrc && !imgError ? (
            <FastImage
              sizes={horizontal ? "(max-width: 640px) 100vw, 480px" : "(max-width: 640px) 45vw, 200px"}
              src={imageSrc}
              alt={item.name}
              onError={() => setImgError(true)}
              className={cn(
                "w-full h-full object-cover transition-all duration-300",
                isUnavailable && "grayscale",
              )}
              loading="lazy"
              decoding="async"
            />
          ) : storefront ? (
            <div className="bb-live-fallback bb-premium-art" data-food-kind={illustration} data-artwork="unavailable" title="Product photo unavailable" aria-hidden="true">
              <span className="bb-premium-art-neutral"><BowlFoodIcon weight="thin" size={30}/><span className="sr-only">Photo unavailable</span></span>
            </div>
          ) : (
            <div
              className="flex h-full w-full flex-col items-center justify-center gap-1.5 overflow-hidden bg-muted text-muted-foreground"
              aria-hidden="true"
            >
              <BowlFoodIcon weight="duotone" className="size-8 opacity-70 md:size-10" />
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] opacity-60">
                Bro &amp; Bro
              </span>
            </div>
          )}

          {isUnavailable && (
            <div className="absolute inset-x-0 bottom-1 flex items-center justify-start pl-1">
              <span className="flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                {isTimegated ? (
                  <ClockIcon weight="bold" className="size-3 shrink-0" />
                ) : (
                  <ProhibitIcon weight="bold" className="size-3 shrink-0" />
                )}
                {overlayText}
              </span>
            </div>
          )}

          {preOrderOnly && !isUnavailable && (
            <div className="absolute top-2 right-1">
              <span className="flex items-center gap-1 rounded-full bg-indigo-950/75 backdrop-blur-sm px-2.5 py-1 text-[11px] font-semibold text-indigo-100">
                <CalendarCheckIcon className="size-3" weight="fill" />
                Pre-Order
              </span>
            </div>
          )}

          <div
            title={veg ? "Veg" : "Non Veg"}
            className={cn(
              "menu-item-dietary-icon absolute top-1 left-1 flex items-center gap-2 rounded-[3px] border bg-white md:top-2 md:left-2 md:size-6 md:origin-top-left md:scale-90 md:rounded-sm md:border-2 md:p-1.5",
              veg ? "border-accent-400" : "border-red-600",
            )}
          >
            <span
              className={cn(
                "size-full rounded-full",
                veg ? "bg-accent-400" : "bg-red-600",
              )}
            />
          </div>
        </button>

        <div className="customer-menu-card-body space-y-1 p-2 md:space-y-2 md:p-3">
          <h3
            title={item.name}
            className={cn(
              "line-clamp-2 min-h-8 text-pretty text-[13px] font-semibold leading-[17px] md:min-h-0 md:text-[15px] md:leading-5 lg:min-h-10 lg:text-[17px]",
              isUnavailable && "text-muted-foreground",
            )}
          >
            {item.name}
          </h3>

          {onRequestLocation && item.description && <p className="line-clamp-2 text-xs text-muted-foreground">{item.description}</p>}
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-1.5 md:gap-2",
              compact && "flex-col items-stretch gap-1 md:flex-row md:items-center",
            )}
          >
            <span
              className={cn(
                "font-semibold text-[14px] leading-5 lg:text-base",
                isUnavailable &&
                  "text-muted-foreground line-through decoration-muted-foreground/60",
              )}
            >
              {item.price != null ? formatCurrency(item.price) : "—"}
            </span>

            {isUnavailable ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-muted-foreground/40 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                {isTimegated ? (
                  <ClockIcon weight="duotone" className="size-3" />
                ) : (
                  <ProhibitIcon weight="duotone" className="size-3" />
                )}
                {bottomLabel}
              </span>
            ) : preOrderOnly ? (
              <span className="text-[11px] font-medium text-primary select-none">
                Tap to pre-order
              </span>
            ) : (
              <QuantitySelector
                qty={qty}
                onAdd={() => {
                  if(onRequestLocation){onRequestLocation();return;}
                  if(hasAddons){setDetailOpen(true);return;}
                  const result=addItem(item);
                  if(storefront && result?.ok) animateCartFlight(cardRef.current);
                }}
                onRemove={() => decreaseItem(item)}
                compact={compact}
                className={compact ? "w-full" : undefined}
              />
            )}
          </div>
        </div>
      </article>

      {!onRequestLocation && preOrderOnly && (
        <CustomerPreOrderDialog
          initialItem={item}
          open={preOrderOpen}
          onOpenChange={setPreOrderOpen}
        />
      )}
      {!onRequestLocation && !preOrderOnly && (
        <ProductDetailDialog
          item={item}
          imageSrc={imageSrc && !imgError ? imageSrc : null}
          open={detailOpen}
          onOpenChange={setDetailOpen}
          outOfStock={isUnavailable}
        />
      )}
    </>
  );
}

MenuItemCard.propTypes = {
  item: PropTypes.object.isRequired,
  overrideUnavailable: PropTypes.bool,
  unavailableLabel: PropTypes.string,
  compact: PropTypes.bool,
  horizontal: PropTypes.bool,
  onRequestLocation: PropTypes.func,
  onEdit: PropTypes.func,
  onDelete: PropTypes.func,
};
