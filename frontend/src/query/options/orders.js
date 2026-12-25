import { queryOptions } from "@tanstack/react-query";
import {
  getMyOrders,
  getMyLiveOrders,
  getOrdersAdmin,
  getAdminOrderDashboard,
  getLiveOrdersAdmin,
  getAdminOrder,
  getAdminPreOrders,
  getAdminPreOrderDashboard,
  getPreOrderItems,
  getAdminPreOrderItems,
  getPaymentConfig,
} from "../../services/order-service";

export const myOrdersOptions = queryOptions({
  queryKey: ["orders", "my"],
  queryFn: getMyOrders,
  staleTime: 1000 * 30,
});

/** Quick while something is cooking, once a minute otherwise. */
export const myLiveOrdersOptions = queryOptions({
  queryKey: ["orders", "my", "live"],
  queryFn: getMyLiveOrders,
  staleTime: 3000,
  retry: false,
  refetchOnMount: "always",
  refetchOnWindowFocus: "always",
  refetchInterval: (query) => (query.state.data?.length ? 6000 : 60000),
});

export const adminOrdersOptions = (params = {}) =>
  queryOptions({
    queryKey: ["orders", "admin", params],
    queryFn: () => getOrdersAdmin(params),
    staleTime: 1000 * 15,
  });

export const adminOrderDashboardOptions = (liveLimit = 12, locationId = null) =>
  queryOptions({
    queryKey: ["orders", "admin", "dashboard", { liveLimit, locationId }],
    queryFn: () => getAdminOrderDashboard({ liveLimit, locationId }),
    staleTime: 1000 * 15,
    refetchInterval: 5000,
    refetchIntervalInBackground: false,
  });

export const liveOrdersAdminOptions = (limit = 12, locationId = null) =>
  queryOptions({
    queryKey: ["orders", "admin", "live", { limit, locationId }],
    queryFn: () => getLiveOrdersAdmin({ limit, locationId }),
    staleTime: 1000 * 15,
  });

export const adminOrderOptions = (id, locationId = null) =>
  queryOptions({
    queryKey: ["orders", "admin", id, locationId],
    queryFn: () => getAdminOrder(id, locationId),
    enabled: !!id,
    staleTime: 1000 * 30,
  });

export const adminPreOrdersOptions = (params = {}) =>
  queryOptions({
    queryKey: ["pre-orders", "admin", params],
    queryFn: () => getAdminPreOrders(params),
    staleTime: 1000 * 15,
  });

export const adminPreOrderDashboardOptions = (upcomingLimit = 12, locationId = null) =>
  queryOptions({
    queryKey: ["pre-orders", "admin", "dashboard", { upcomingLimit, locationId }],
    queryFn: () => getAdminPreOrderDashboard({ upcomingLimit, locationId }),
    staleTime: 1000 * 15,
  });

export const preOrderItemsOptions = (locationId) => queryOptions({
  queryKey: ["pre-orders", "items", locationId ?? "global"],
  queryFn: () => getPreOrderItems(locationId),
  staleTime: 1000 * 60 * 5, // 5 min — public, no auth needed
});

export const adminPreOrderItemsOptions = (locationId) => queryOptions({
  queryKey: ["pre-orders", "items", "admin", locationId],
  queryFn: () => getAdminPreOrderItems(locationId),
  enabled: !!locationId,
  staleTime: 1000 * 60 * 5,
});

/** Public — no auth needed. Used in cart to show Pay at Stall option. */
export const paymentConfigOptions = (locationId = null) => queryOptions({
  queryKey: ["payment", "config", locationId ?? null],
  queryFn: () => getPaymentConfig(locationId),
  staleTime: 0,
  refetchOnMount: "always",
  refetchOnWindowFocus: true,
  refetchOnReconnect: true,
  retry: 2,
});

