import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services";
import { useSeesPrices } from "@/hooks/useSeesPrices";

/**
 * What this location takes out of a price, and each dish's GST rate and saved profit %.
 * Only a super admin gets those. For everyone else `hidden` is true and `dish` gives what each dish costs and brings in.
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
    const dishes = new Map((data?.dishes || []).map(dish => [dish.id, dish]));
    return {
      terms: (seesPrices && data?.terms) || null, isError: query.isError, isLoading: query.isLoading,
      hidden: !seesPrices, ready: Boolean(data) && !query.isFetching, dishes: data?.dishes || [], dish: id => dishes.get(id),
      saved: id => byId.get(id),
      gstRate: id => Number(byId.get(id)?.gstRate ?? data?.terms?.defaultGstRate ?? 0),
    };
  }, [data, seesPrices, query.isError, query.isLoading, query.isFetching]);
}
