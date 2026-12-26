import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { myLiveOrdersOptions, myOrdersOptions } from "@/query/options/orders";

/**
 * The order this page is about, kept up to date. The light live list answers most of the time; an order it does not
 * carry (a pre-order for another day, a payment still being confirmed, one already collected) comes from the full list.
 */
export function useOrder(id) {
  const { user } = useAuth(), signedIn = Boolean(user?.token);
  const live = useQuery({ ...myLiveOrdersOptions, enabled: signedIn });
  const same = (order) => id != null && String(order?.id) === String(id);
  const list = Array.isArray(live.data) ? live.data : [];
  // Opened without an order (an old link): the newest one being made is the best answer.
  const now = id == null ? [...list].sort((a, b) => b.id - a.id)[0] : list.find(same);
  const missing = signedIn && id != null && live.isFetched && !now;
  const all = useQuery({ ...myOrdersOptions, staleTime: 5000, enabled: missing, refetchInterval: missing ? 15000 : false });
  const found = now || (missing && Array.isArray(all.data) ? all.data.find(same) : undefined);
  const [last, setLast] = useState(null);
  if (found && found !== last) setLast(found); // kept, so a slow answer never empties the page
  return { order: found || (last && (id == null || same(last)) ? last : null), updatedAt: live.dataUpdatedAt, waiting: signedIn && !live.isFetched, offline: live.isError };
}
