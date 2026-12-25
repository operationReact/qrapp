import { useState } from "react";
import { CheckIcon, ForkKnifeIcon } from "@phosphor-icons/react";
import FastImage from "@/components/shared/FastImage";
import { useTickItem } from "@/hooks/useKitchenActions";
import { canTick } from "@/lib/kitchenQueue";
import { baseURL } from "@/services";
import "@/styles/kitchen-queue.css";

const absolute = (url) => (!url ? null : /^(https?:|data:|blob:)/.test(url) ? url : `${baseURL}${url}`);

export function Photo({ item, sizes = "48px" }) {
  const sources = [item.imageUrl, item.categoryImageUrl].map(absolute).filter(Boolean);
  const [failed, setFailed] = useState(0);
  return <span className="kq-photo">
    {sources[failed] ? <FastImage key={sources[failed]} src={sources[failed]} sizes={sizes} alt="" loading="lazy" onError={() => setFailed((n) => n + 1)} /> : <ForkKnifeIcon size={20} aria-hidden="true" />}
    {typeof item.isVeg === "boolean" && <i data-veg={item.isVeg || undefined} role="img" aria-label={item.isVeg ? "Vegetarian" : "Non-vegetarian"} />}
  </span>;
}

/** The items of an order. While several are being made, each row is a tick: tap it when that item is done. */
export default function KitchenItems({ order, locationId, prices = false }) {
  const tick = useTickItem(locationId);
  const items = order.items || [];
  if (!items.length) return <p className="kq-none">No items on this order</p>;
  const ticking = canTick(order);
  return <ul className="kq-items">
    {items.map((item, index) => {
      const inside = <>
        <Photo item={item} />
        <span className="kq-qty">{item.quantity}×</span>
        <span className="kq-name">{item.name || "Item"}</span>
        {prices && <span className="kq-price">₹{(Number(item.subtotal) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>}
      </>;
      return <li key={item.lineId ?? index} data-done={(ticking && item.ready) || undefined}>
        {ticking ? <button type="button" role="checkbox" aria-checked={Boolean(item.ready)} aria-label={`${item.quantity} ${item.name}, done`}
          onClick={() => tick.mutate({ orderId: order.id, lineId: item.lineId, ready: !item.ready })}>
          {inside}<span className="kq-tick" aria-hidden="true"><CheckIcon size={17} weight="bold" /></span>
        </button> : <div>{inside}</div>}
      </li>;
    })}
  </ul>;
}
