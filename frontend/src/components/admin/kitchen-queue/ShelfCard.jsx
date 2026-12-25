import { useRef } from "react";
import { CheckIcon } from "@phosphor-icons/react";
import { orderCall } from "@/lib/liveOrder";
import { isOrderPaid } from "@/lib/utils";
import { useTickItem } from "@/hooks/useKitchenActions";
import { canTick, isLate, stageOf, STAGES, timeWords, toneOf, waited } from "@/lib/kitchenQueue";
import { Photo } from "./KitchenItems";
import KitchenAction from "./KitchenAction";

const FAR = 64; // how far down a card is pulled before it counts

/** One order on its shelf. Pull it down by the photo to do the same as its button; tap to open the details. */
export default function ShelfCard({ order, locationId, onOpen }) {
  const tick = useTickItem(locationId);
  const pull = useRef(null);
  const stage = stageOf(order), items = order.items || [], ticking = canTick(order), call = orderCall(order);

  const start = (event) => { pull.current = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY, card: event.currentTarget.closest("article"), by: 0 } : null; };
  const drag = (event) => {
    const p = pull.current;
    if (!p) return;
    const down = event.clientY - p.y;
    if (!p.on) {
      if (Math.abs(down) < 8 || Math.abs(down) < Math.abs(event.clientX - p.x)) return;
      p.on = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    p.by = Math.max(0, down);
    p.card.style.transform = `translateY(${p.by}px)`;
    p.card.dataset.pull = p.by > FAR ? "far" : "on";
  };
  const drop = (event) => {
    const p = pull.current;
    if (!p?.on) return;
    p.card.style.transform = "";
    delete p.card.dataset.pull;
    if (event.type === "pointerup" && p.by > FAR) {
      navigator.vibrate?.(20);
      p.card.querySelector(".kq-go")?.click();
    }
  };
  const open = () => { if (!pull.current?.on) onOpen(order.id); };

  return <article className="ks-card" data-tone={toneOf(order)}>
    <button type="button" className="ks-top" onClick={open} onPointerDown={start} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop}
      aria-label={`Order ${call}, ${STAGES[stage]?.label}, ${timeWords(order)}. Open details`}>
      <span className="ks-photos" data-many={items.length > 1 || undefined}>{items.slice(0, 2).map((item, index) => <Photo key={item.lineId ?? index} item={item} sizes="76px" />)}</span>
      <strong title={order.orderNumber}>{call}</strong>
    </button>
    <p className="ks-time"><b>{isLate(order) ? `Late, ${waited(order.stageAgeMinutes)}` : waited(order.stageAgeMinutes)}</b>{stage !== "READY" && !isOrderPaid(order) && <em>Not paid</em>}<span>{order.userName || "Guest"}</span></p>
    <ul>{items.map((item, index) => <li key={item.lineId ?? index}>
      {ticking ? <button type="button" role="checkbox" aria-checked={Boolean(item.ready)} aria-label={`${item.quantity} ${item.name}, done`}
        onClick={() => tick.mutate({ orderId: order.id, lineId: item.lineId, ready: !item.ready })}>
        <i aria-hidden="true"><CheckIcon size={15} weight="bold" /></i><span><b>{item.quantity}</b> {item.name || "Item"}</span>
      </button> : <span><b>{item.quantity}</b> {item.name || "Item"}</span>}
    </li>)}</ul>
    <KitchenAction order={order} locationId={locationId} compact />
  </article>;
}
