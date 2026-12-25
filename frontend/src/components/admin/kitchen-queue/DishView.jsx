import { toast } from "sonner";
import { CheckIcon, CircleNotchIcon, CookingPotIcon } from "@phosphor-icons/react";
import { orderCall } from "@/lib/liveOrder";
import { canTick, dishesOf, shelvesOf, stageOf, toneOf } from "@/lib/kitchenQueue";
import { useNextStage, useTickItem } from "@/hooks/useKitchenActions";
import { Photo } from "./KitchenItems";
import KitchenAction from "./KitchenAction";

/** One order's share of a dish. A new order starts cooking; a cooking one gets this dish ticked, and the last tick makes it ready. */
function Token({ order, item, last, locationId, onTick }) {
  const move = useNextStage(locationId), tick = useTickItem(locationId);
  const fresh = stageOf(order) === "NEW", call = orderCall(order), many = item.quantity > 1;
  const Icon = move.isPending ? CircleNotchIcon : fresh ? CookingPotIcon : CheckIcon;
  const act = () => {
    if (fresh) move.mutate({ orderId: order.id, status: "PREPARING", call });
    else if (last || !canTick(order)) move.mutate({ orderId: order.id, status: "READY", call });
    else {
      const line = { orderId: order.id, lineId: item.lineId };
      tick.mutate({ ...line, ready: true });
      onTick(`${call}: ${item.name} done`, line);
    }
  };
  return <button type="button" data-tone={toneOf(order)} onClick={act} disabled={move.isPending} aria-label={`Order ${call}, ${item.quantity} ${item.name}, ${fresh ? "start cooking" : "done"}`}>
    <b>{call}</b><small>{many && `${item.quantity} pcs, `}{fresh ? "start" : "done"}</small><Icon size={17} weight="bold" className={move.isPending ? "animate-spin" : undefined} aria-hidden="true" />
  </button>;
}

export default function DishView({ orders, locationId, onOpen }) {
  // Kept here, not in the token: a ticked token is gone by the time someone taps Undo.
  const untick = useTickItem(locationId);
  const onTick = (words, line) => toast.success(words, { duration: 6000, action: { label: "Undo", onClick: () => untick.mutate({ ...line, ready: false }) } });
  const dishes = dishesOf(orders), ready = shelvesOf(orders)[2].orders;
  return <div className="kv">
    <div className="kv-dishes">
      {dishes.map((dish) => <section key={dish.name} aria-label={`${dish.count} ${dish.name}`}>
        <Photo item={dish.item} sizes="104px" />
        <div><h2>{dish.name}<b>{dish.count}</b></h2>
          <div className="kv-tokens">{dish.lines.map(({ order, item, last }, index) => <Token key={`${order.id}-${item.lineId ?? index}`} order={order} item={item} last={last} locationId={locationId} onTick={onTick} />)}</div></div>
      </section>)}
      {!dishes.length && <p className="kv-none">Nothing to cook right now.</p>}
    </div>
    {ready.length > 0 && <section className="kv-ready" aria-label="Ready to give"><h2>Ready to give<b>{ready.length}</b></h2>
      <div>{ready.map((order) => <span key={order.id}><button type="button" onClick={() => onOpen(order.id)} aria-label={`Order ${orderCall(order)}. Open details`}>{orderCall(order)}</button><KitchenAction order={order} locationId={locationId} compact /></span>)}</div>
    </section>}
  </div>;
}
