import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "./index";

const path = "/api/admin/exclusive-menu", at = locationId => ({ params: { locationId } }), body = response => response.data;
export const exclusiveMenuOptions = locationId => queryOptions({ queryKey: ["exclusive-menu", locationId], queryFn: () => apiClient.get(path, at(locationId)).then(body) });
export const saveExclusiveItem = (locationId, item) => apiClient.post(`${path}/items`, item, at(locationId)).then(body);
export const showExclusiveItem = (locationId, productId, change) => apiClient.patch(`${path}/items/${productId}`, change, at(locationId));
export const copyExclusiveMenu = (locationId, from) => apiClient.post(`${path}/copy`, null, { params: { locationId, from } }).then(body);
export const getExclusiveSheet = locationId => apiClient.get(`${path}/sheet`, { ...at(locationId), responseType: "blob" }).then(body);
export const checkExclusiveSheet = (locationId, file) => { const form = new FormData(); form.append("file", file); return apiClient.post(`${path}/sheet/check`, form, at(locationId)).then(body); };
export const saveExclusiveSheet = (locationId, rows) => apiClient.post(`${path}/sheet/save`, rows, at(locationId)).then(body);
export const saveExclusiveSupplier = (locationId, supplier) => apiClient.post(`${path}/suppliers`, supplier, at(locationId)).then(body);
export const addStockBill = (locationId, bill, file) => {
  const form = new FormData();
  form.append("bill", new Blob([JSON.stringify(bill)], { type: "application/json" }));
  if (file) form.append("file", file);
  return apiClient.post(`${path}/bills`, form, at(locationId)).then(body);
};
export const undoStockBill = (locationId, id) => apiClient.post(`${path}/bills/${id}/undo`, null, at(locationId));
export const paySupplier = (locationId, payment) => apiClient.post(`${path}/payments`, payment, at(locationId)).then(body);
export const undoSupplierPayment = (locationId, id) => apiClient.post(`${path}/payments/${id}/undo`, null, at(locationId));
/** The server's own words for what was wrong, or `fallback`. */
export const exclusiveError = (error, fallback) => { const data = error?.response?.data; return (error?.response?.status < 500 && typeof data?.message === "string" && data.message.includes(" ") && data.message) || fallback; };
