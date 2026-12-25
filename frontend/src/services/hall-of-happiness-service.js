import { apiClient } from "./index";

export const getHallOfHappiness = ({ page = 0, size = 8, locationId } = {}) =>
  apiClient.get("/api/hall-of-happiness", { params: { page, size, locationId } }).then((r) => r.data);

export const getHallOfHappinessConfig = (locationId) =>
  apiClient.get("/api/hall-of-happiness/config", { params: { locationId } }).then((r) => r.data);

export const setHallOfHappinessEnabled = (locationId, enabled) =>
  apiClient.patch("/api/admin/hall-of-happiness/config", { enabled }, { params: { locationId } }).then((r) => r.data);

export const getMyHallOfHappinessPhotos = ({ page = 0, size = 50 } = {}) =>
  apiClient.get("/api/hall-of-happiness/my", { params: { page, size } }).then((r) => r.data);

export const reportHallPhoto = (id, reason) =>
  apiClient.post(`/api/hall-of-happiness/photos/${id}/report`, { reason }).then((r) => r.data);

export const blockHallPhotoOwner = (id) =>
  apiClient.post(`/api/hall-of-happiness/photos/${id}/block`).then((r) => r.data);

export const getHallBlocks = () =>
  apiClient.get("/api/hall-of-happiness/my/blocks").then((r) => r.data);

export const unblockAllHallOwners = () =>
  apiClient.delete("/api/hall-of-happiness/my/blocks").then((r) => r.data);

export const withdrawHallPhoto = (id) =>
  apiClient.delete(`/api/hall-of-happiness/my/${id}`).then((r) => r.data);

export const getMyHallPhotosForOrder = (orderId) =>
  apiClient.get(`/api/hall-of-happiness/my/orders/${orderId}/photos`).then((r) => r.data);

export const getHallOfHappinessEligibility = (orderId) =>
  apiClient.get(`/api/hall-of-happiness/my/orders/${orderId}/eligibility`).then((r) => r.data);

export const markHallInvitation = (orderId, action) =>
  apiClient.post(`/api/hall-of-happiness/my/orders/${orderId}/invitation/${action}`).then((r) => r.data);

export const updateHallPhotoConsent = (id, granted) =>
  apiClient.patch(`/api/hall-of-happiness/my/${id}/consent`, null, { params: { granted } }).then((r) => r.data);

export const uploadHallPhotosForOrder = ({ orderId, photos, consent, termsVersion, title, showMenu, onUploadProgress }) => {
  const form = new FormData();
  photos.forEach(({ file, caption }) => {
    form.append("files", file);
    form.append("captions", caption.trim());
  });
  form.append("consent", String(consent));
  form.append("termsVersion", termsVersion);
  form.append("title", title);
  form.append("showMenu", String(Boolean(showMenu)));
  return apiClient.post(`/api/hall-of-happiness/my/orders/${orderId}/photos`, form, {
    onUploadProgress,
  }).then((r) => r.data);
};

export const getAdminHallOfHappiness = (params = {}) =>
  apiClient.get("/api/admin/hall-of-happiness", { params }).then((r) => r.data);

/** Every photo in these states. The server gives 50 at a time. */
export async function getAdminWallPhotos(statuses, locationId) {
  const all = [];
  for (const status of statuses) for (let page = 0; page < 12; page++) {
    const found = await getAdminHallOfHappiness({ status, page, size: 50, ...(locationId != null ? { locationId } : {}) });
    all.push(...(found?.content || []));
    if (page + 1 >= (found?.totalPages || 1)) break;
  }
  return all;
}
export const getWallStats = (ids) => apiClient.get("/api/admin/hall-of-happiness/stats", { params: { ids: ids.join(",") } }).then((r) => r.data);

export const updateAdminHallPhoto = (id, payload) => {
  if (!payload?.file) {
    return apiClient.patch(`/api/admin/hall-of-happiness/photos/${id}`, payload).then((r) => r.data);
  }

  const form = new FormData();
  form.append("file", payload.file);
  for (const [key, value] of Object.entries(payload)) {
    if (key !== "file" && value !== undefined && value !== null) {
      form.append(key, String(value));
    }
  }
  return apiClient.patch(`/api/admin/hall-of-happiness/photos/${id}`, form).then((r) => r.data);
};

export const runHallPhotoAction = (id, action) =>
  (action === "remove"
    ? apiClient.delete(`/api/admin/hall-of-happiness/photos/${id}`)
    : apiClient.post(`/api/admin/hall-of-happiness/photos/${id}/${action}`)).then((r) => r.data);

export const createCuratedHallPhoto = ({ file, caption, eventLabel, description, locationId, global, publish = false, permissionConfirmed = false, joins, onUploadProgress }) => {
  const form = new FormData();
  form.append("file", file);
  if (caption) form.append("caption", caption);
  if (eventLabel) form.append("eventLabel", eventLabel);
  if (description) form.append("description", description);
  if (locationId) form.append("locationId", locationId);
  form.append("global", String(Boolean(global)));
  form.append("publish", String(Boolean(publish)));
  form.append("permissionConfirmed", String(Boolean(permissionConfirmed)));
  if (joins) form.append("joins", joins);
  return apiClient.post("/api/admin/hall-of-happiness/curated", form, { onUploadProgress }).then((r) => r.data);
};
