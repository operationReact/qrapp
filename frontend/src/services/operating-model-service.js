import { apiClient } from "@/services";

const base = "/api/admin/operating-models", finance = "/api/admin/operator-finance", data = response => response.data;
export const OPERATORS_KEY = ["admin", "operating-models"];
const read = (name, url, more) => ({ queryKey: [...OPERATORS_KEY, ...[].concat(name)], queryFn: () => apiClient.get(url).then(data), ...more });

export const operatorsOptions = () => read("operators", `${base}/operators`);
export const foodCourtsOptions = () => read("locations", `${base}/locations`);
export const accountsOptions = id => read(["accounts", String(id)], `${base}/operators/${id}/accounts`);
export const settlementsOptions = () => read("settlement-drafts", `${base}/settlement-drafts`);
export const settlementLinesOptions = id => read(["settlement-drafts", id, "lines"], `${base}/settlement-drafts/${id}/lines`);
export const settlementFinanceOptions = id => read(["finance", id], `${finance}/drafts/${id}`, { refetchInterval: 15000 });
export const refundsOptions = () => read("refund-adjustments", `${finance}/refunds`);
export const ratesOptions = () => read("pricing-rates", "/api/admin/item-pricing/rates");

export const registerOperator = body => apiClient.post(`${base}/operators`, body).then(data);
export const editOperator = (id, body) => apiClient.patch(`${base}/operators/${id}`, body).then(data);
export const removeOperator = (id, next) => apiClient.post(`${base}/operators/${id}/remove`, { next }).then(data);
export const restoreOperator = id => apiClient.post(`${base}/operators/${id}/restore`).then(data);
export const saveFoodCourt = (id, body) => apiClient.put(`${base}/locations/${id}`, body).then(data);
export const addAccount = (id, body) => apiClient.post(`${base}/operators/${id}/accounts`, body).then(data);
export const switchAccount = (id, userId, active) => apiClient.patch(`${base}/operators/${id}/accounts/${userId}`, null, { params: { active } }).then(data);
export const makeSettlement = body => apiClient.post(`${base}/settlement-drafts`, body).then(data);
export const voidSettlement = id => apiClient.post(`${base}/settlement-drafts/${id}/void`).then(data);
export const settlementStep = (id, name, body) => apiClient.post(`${finance}/drafts/${id}/${name}`, body).then(data);
export const adjustRefund = (id, body) => apiClient.post(`${finance}/refunds/${id}/adjust`, body).then(data);
export const saveRates = body => apiClient.put("/api/admin/item-pricing/rates", body).then(data);
