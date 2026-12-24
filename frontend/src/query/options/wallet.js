import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import {
  adminGetWalletMinTopUp,
  walletGetBalance,
  walletGetOverview,
  walletGetTopUpConfig,
  walletGetTransactions,
} from "../../services/wallet-service";

export const walletBalanceOptions = queryOptions({
  queryKey: ["wallet", "balance"],
  queryFn: walletGetBalance,
  staleTime: 1000 * 60,
});

export const walletOverviewOptions = queryOptions({
  queryKey: ["wallet", "overview"],
  queryFn: walletGetOverview,
  staleTime: 1000 * 60,
});

export const walletHistoryOptions = (kind) =>
  infiniteQueryOptions({
    queryKey: ["wallet", "transactions", { kind }],
    queryFn: ({ pageParam }) => walletGetTransactions({ page: pageParam, kind }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last?.last === false ? pages.length : undefined),
    staleTime: 1000 * 30,
  });

export const walletTopUpConfigOptions = queryOptions({
  queryKey: ["wallet", "top-up-config"],
  queryFn: walletGetTopUpConfig,
  staleTime: 1000 * 60 * 5,
});

export const adminWalletMinTopUpOptions = queryOptions({
  queryKey: ["admin", "wallet", "min-top-up"],
  queryFn: adminGetWalletMinTopUp,
});
