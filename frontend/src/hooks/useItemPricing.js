import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services";
import { useSeesPrices } from "@/hooks/useSeesPrices";

/**
 * What this location takes out of a price, and each dish's GST rate and saved profit %.
 * Anyone but a super admin (`asksFirst`) gets no price or charges, and sends cost and profit for approval. An operator (`operatorView`) also gets what they are paid.
 */
export function useItemPricing(locationId) {
  const seesPrices = useSeesPrices();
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
      asksFirst: !seesPrices, operatorView: data?.operatorView === true, isSuccess: query.isSuccess,
      saved: id => byId.get(id),
      gstRate: id => Number(byId.get(id)?.gstRate ?? data?.terms?.defaultGstRate ?? 0),
    };
  }, [data, seesPrices, query.isError, query.isLoading, query.isSuccess]);
}
