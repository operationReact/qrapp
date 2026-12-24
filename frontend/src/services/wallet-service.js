import { apiClient } from "./index";

export const walletGetBalance = () =>
  apiClient.get("/api/wallet/balance").then((r) => r.data);

export const walletGetOverview = () =>
  apiClient.get("/api/wallet/overview").then((r) => r.data);

/** kind: ALL, ADDED, SPENT or REFUND. */
export const walletGetTransactions = ({ page = 0, size = 15, kind = "ALL" } = {}) =>
  apiClient.get("/api/wallet/transactions", { params: { page, size, kind } }).then((r) => r.data);

/** Where a Razorpay top-up stands: PENDING, SUCCESS or FAILED. */
export const walletGetTopUp = (orderId) =>
  apiClient.get(`/api/wallet/top-ups/${encodeURIComponent(orderId)}`).then((r) => r.data);

export const walletCreateOrder = (data) =>
  apiClient.post("/api/wallet/create-order", data).then((r) => r.data);

export const walletCreatePhonePeOrder = (data) =>
  apiClient.post("/api/wallet/phonepe/create-order", data).then((r) => r.data);

export const walletVerifyPayment = (data) =>
  apiClient.post("/api/wallet/verify-payment", data).then((r) => r.data);

export const walletGetTopUpConfig = () =>
  apiClient.get("/api/wallet/top-up-config").then((r) => r.data);

export const adminGetWalletMinTopUp = () =>
  apiClient.get("/admin/wallet/min-top-up").then((r) => r.data);

export const adminSetWalletMinTopUp = (amount) =>
  apiClient.put("/admin/wallet/min-top-up", { amount }).then((r) => r.data);
