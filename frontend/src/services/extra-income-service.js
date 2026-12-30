import { apiClient } from "@/services";

/** Bro & Bro's products at this food court, the operator's share of each, and what they earned this month. */
export const extraIncomeOptions = locationId => ({
  queryKey: ["extra-income", locationId], staleTime: 60_000,
  queryFn: () => apiClient.get("/api/admin/operator-extra-income", { params: { locationId } }).then(response => response.data),
});
export const earnedOf = data => (data?.products || []).reduce((sum, product) => sum + Number(product.earned), 0);
/** What the operator is due for a period: their dishes, their profit on them, and their share of our products. */
export const operatorEarningsOptions = (locationId, period) => ({
  queryKey: ["extra-income", locationId, "earnings", period], staleTime: 60_000,
  queryFn: () => apiClient.get("/api/admin/operator-extra-income/earnings", { params: { locationId, ...period } }).then(response => response.data),
});
