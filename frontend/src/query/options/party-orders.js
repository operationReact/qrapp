import { queryOptions } from "@tanstack/react-query";
import { getMyPartyBids, getPartyBids, getPartyBidsWaiting, getPartyOperators, getPartyOrdersAdmin, getMyPartyOrders } from "../../services/party-order-service";

export const partyOrdersOptions = queryOptions({
  queryKey: ["party-orders"],
  queryFn: getPartyOrdersAdmin,
  staleTime: 1000 * 60,
});

export const myPartyOrdersOptions = queryOptions({
  queryKey: ["my-party-orders"],
  queryFn: getMyPartyOrders,
  staleTime: 1000 * 30,
});

/** Every operator's price, for the super admin. */
export const partyBidsOptions = queryOptions({ queryKey: ["party-bids"], queryFn: getPartyBids, staleTime: 1000 * 20 });
export const partyOperatorsOptions = queryOptions({ queryKey: ["party-operators"], queryFn: getPartyOperators, staleTime: 1000 * 300 });
/** The parties one operator was asked about, and how many need an answer. */
export const myPartyBidsOptions = (locationId) => queryOptions({ queryKey: ["my-party-bids", locationId], queryFn: () => getMyPartyBids(locationId), staleTime: 1000 * 20 });
export const partyBidsWaitingOptions = (locationId) => queryOptions({ queryKey: ["party-bids-waiting", locationId], queryFn: () => getPartyBidsWaiting(locationId), staleTime: 1000 * 30, refetchInterval: 120_000 });
