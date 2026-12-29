import { apiClient } from "@/services";

/** Bro & Bro's products at this food court, the operator's share of each, and what they earned this month. */
export const extraIncomeOptions = locationId => ({
  queryKey: ["extra-income", locationId], staleTime: 60_000,
  queryFn: () => apiClient.get("/api/admin/operator-extra-income", { params: { locationId } }).then(response => response.data),
});
export const earnedOf = data => (data?.products || []).reduce((sum, product) => sum + Number(product.earned), 0);
