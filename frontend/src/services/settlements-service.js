import { apiClient } from "@/services";

const path = "/api/admin/settlements", data = response => response.data;
export const getSettlements = range => apiClient.get(path, { params: range }).then(data);
export const getSettlementLines = id => apiClient.get(`${path}/${encodeURIComponent(id)}`).then(data);
export const checkSettlements = () => apiClient.post(`${path}/check`, null, { timeout: 120000 }).then(data);
