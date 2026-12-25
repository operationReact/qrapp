import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services";

/** What this location takes out of a price, and each dish's GST rate and saved profit %. */
export function useItemPricing(locationId) {
  const query = useQuery({
    queryKey: ["item-pricing", locationId],
    queryFn: () => apiClient.get("/menu/item-pricing", { params: { locationId } }).then(r => r.data),
    enabled: Boolean(locationId),
    staleTime: 60_000,
  });
  const { data } = query;
  return useMemo(() => {
    const byId = new Map((data?.items || []).map(row => [row.id, row]));
    return {
      terms: data?.terms || null, isError: query.isError, isLoading: query.isLoading,
      saved: id => byId.get(id),
      gstRate: id => Number(byId.get(id)?.gstRate ?? data?.terms?.defaultGstRate ?? 0),
    };
  }, [data, query.isError, query.isLoading]);
}
