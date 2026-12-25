import { lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { myLiveOrdersOptions } from "@/query/options/orders";

const LiveOrderShow = lazy(() => import("./LiveOrderShow"));

/** Loads the show only for a customer who is waiting for an order. */
export default function LiveOrders() {
  const { user } = useAuth();
  const { data, dataUpdatedAt } = useQuery({ ...myLiveOrdersOptions, enabled: Boolean(user?.token) });
  if (!user?.token || !Array.isArray(data) || !data.length) return null;
  return <Suspense fallback={null}><LiveOrderShow orders={data} updatedAt={dataUpdatedAt} /></Suspense>;
}
