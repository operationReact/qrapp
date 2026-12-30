import { apiClient } from "@/services";

const path = "/admin/menu/reviews", data = response => response.data;

export const sendItemsForApproval = ({ locationId, fileName, rows, note }) => apiClient.post(path, { locationId, fileName, rows, note }).then(data);
export const getMyMenuItems = locationId => apiClient.get(`${path}/mine`, { params: { locationId } }).then(data);
export const replyAboutItem = (itemId, reply) => apiClient.post(`${path}/items/${itemId}/reply`, reply).then(data);
export const getMenuReviews = () => apiClient.get(path).then(data);
export const getMenuReview = id => apiClient.get(`${path}/${id}`).then(data);
export const askAboutItem = (id, itemId, question) => apiClient.post(`${path}/${id}/items/${itemId}/ask`, question).then(data);
export const rejectItem = (id, itemId, message) => apiClient.post(`${path}/${id}/items/${itemId}/reject`, { message }).then(data);
export const approveItems = (id, items) => apiClient.post(`${path}/${id}/approve`, { items }, { timeout: 120000 }).then(data);
/** Deletes items for both sides. An approved one comes off the menu too. Answers with every id that went, for `restoreItems`. */
export const deleteItems = (locationId, ids) => apiClient.post(`${path}/delete`, { locationId, ids }).then(data);
export const restoreItems = (locationId, ids) => apiClient.post(`${path}/restore`, { locationId, ids }).then(data);

/** How many items need this person. With no location it counts every food court, for a super admin. */
export const menuWaitingOptions = locationId => ({
  queryKey: ["menu-waiting", locationId ?? "all"],
  queryFn: () => apiClient.get(`${path}/waiting`, { params: locationId ? { locationId } : {} }).then(data),
  staleTime: 30_000, refetchInterval: 120_000,
});
/** Everything that changes when an item is sent, answered or decided. */
export const MENU_REVIEW_KEYS = ["menu-reviews", "menu-review", "my-menu-items", "menu-waiting", "menu", "categories", "item-pricing"];
