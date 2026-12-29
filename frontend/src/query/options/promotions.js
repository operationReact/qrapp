import { queryOptions } from "@tanstack/react-query";
import { fetchAllPromotions, fetchPromotionResults } from "../../services/promotion-service";

export const promotionsOptions = (activeLocationId = null) =>
  queryOptions({
    queryKey: ["promotions", activeLocationId],
    queryFn: () => fetchAllPromotions(activeLocationId),
    staleTime: 1000 * 60 * 2,
  });

export const promotionResultsOptions = (activeLocationId = null) =>
  queryOptions({
    queryKey: ["promotions", "results", activeLocationId],
    queryFn: () => fetchPromotionResults(activeLocationId),
    staleTime: 1000 * 60 * 2,
    retry: 1,
  });
