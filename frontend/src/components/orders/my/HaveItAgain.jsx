import PropTypes from "prop-types";
import { useQuery } from "@tanstack/react-query";
import { PlusIcon } from "@phosphor-icons/react";
import { useCart } from "@/context/CartContext";
import { useLocation as useFoodCourt } from "@/context/LocationContext";
import { menuOptions } from "@/query/options/menu";
import { dishesAgain, rupees, shortDay } from "@/lib/orderHistory";
import { isPreOrderOnly } from "@/lib/preOrderFlow";
import { Photo } from "./parts";

const orderable = (item) => [undefined, null, true, "true", 1, "1"].includes(item.available) && item.stockStatus !== "OUT_OF_STOCK" && !isPreOrderOnly(item);

/** Dishes from past orders that the chosen food court can make now. One tap puts one in the cart. */
export default function HaveItAgain({ orders, onAdded }) {
  const { activeLocationId } = useFoodCourt(), { cart, addItem } = useCart();
  const { data } = useQuery({ ...menuOptions({ locationId: activeLocationId }), enabled: Boolean(activeLocationId) && orders.length > 0 });
  const dishes = dishesAgain(orders, data, orderable);
  if (!dishes.length) return null;
  const inCart = (dish) => cart.filter((line) => String(line.id) === String(dish.id)).reduce((sum, line) => sum + (line.quantity || 0), 0);
  return <section className="mo-again-shelf"><h2>Have it again?</h2><ul>{dishes.map(({ dish, at }) => { const count = inCart(dish); return <li key={dish.id}>
    <Photo url={dish.imageUrl} sizes="180px" /><small>{shortDay(at)}</small><div><p><strong>{dish.name}</strong><span>{rupees(dish.price)}</span></p>
      <button key={count} type="button" data-in={count > 0 || undefined} aria-label={`Add ${dish.name} to the cart${count ? `, ${count} in it now` : ""}`} onClick={() => { if (addItem(dish)?.ok) onAdded(); }}>{count ? `×${count}` : <PlusIcon weight="bold" />}</button></div></li>; })}</ul></section>;
}
HaveItAgain.propTypes = { orders: PropTypes.array.isRequired, onAdded: PropTypes.func.isRequired };
