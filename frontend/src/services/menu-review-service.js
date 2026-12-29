import { apiClient } from "@/services";

const path = "/admin/menu/reviews", data = response => response.data;

export const sendMenuForReview = (locationId, fileName, rows) => apiClient.post(path, { locationId, fileName, rows }).then(data);
export const getSentMenus = locationId => apiClient.get(`${path}/sent`, { params: { locationId } }).then(data);
export const getMenuReviews = () => apiClient.get(path).then(data);
export const getMenuReview = id => apiClient.get(`${path}/${id}`).then(data);
export const saveSuggestion = (id, itemId, suggestion) => apiClient.put(`${path}/${id}/items/${itemId}`, suggestion).then(data);
export const emailMenuReview = (id, recipient) => apiClient.post(`${path}/${id}/email`, { recipient }, { timeout: 60000 }).then(data);
export const putMenuLive = id => apiClient.post(`${path}/${id}/live`, null, { timeout: 120000 }).then(data);
export const closeMenuReview = id => apiClient.post(`${path}/${id}/close`).then(data);
