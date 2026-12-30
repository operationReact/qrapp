import { apiClient } from "./index";

export const getMyOrders = () =>
  apiClient.get("/orders/me").then((r) => r.data);

/** Only the orders the customer is waiting for now; light enough to ask for every few seconds. */
export const getMyLiveOrders = () =>
  apiClient.get("/orders/me/live").then((r) => r.data);

export const cancelMyOrder = (orderId) =>
  apiClient.post(`/orders/${orderId}/cancel`).then((r) => r.data);

export const raiseOrderSupportRequest = (orderId, message) =>
  apiClient.post(`/orders/${orderId}/support-request`, { message }).then((r) => r.data);

export const downloadInvoice = (orderId) =>
  apiClient.get(`/orders/${orderId}/invoice`, { responseType: "blob" }).then((r) => r.data);

/** Today's price and availability of every cart line, in the same order. Works signed out too. */
export const checkCart = (locationId, items) =>
  apiClient.post("/orders/cart-check", { locationId, items }).then((r) => r.data);

export const createOrder = (data, locationId) => {
  const payload = locationId ? { ...data, locationId } : data;
  return apiClient.post("/orders", payload).then((r) => r.data);
};

export const getOrdersAdmin = ({
  page = 0,
  size = 10,
  status,
  paymentStatus,
  refundStatus,
  query,
  liveOnly,
  locationId,
  from,
  to,
  dateField,
} = {}) => {
  const params = { page, size };
  if (status) params.status = status;
  if (paymentStatus) params.paymentStatus = paymentStatus;
  if (refundStatus) params.refundStatus = refundStatus;
  if (query) params.query = query;
  if (typeof liveOnly === "boolean") params.liveOnly = liveOnly;
  if (locationId != null) params.locationId = locationId;
  if (from) params.from = from;
  if (to) params.to = to;
  if (dateField) params.dateField = dateField;
  return apiClient.get("/admin/orders", { params }).then((r) => r.data);
};

export const getAdminOrderDashboard = ({ liveLimit = 12, locationId } = {}) => {
  const params = { liveLimit };
  if (locationId != null) params.locationId = locationId;
  return apiClient.get("/admin/orders/dashboard", { params }).then((r) => r.data);
};

export const getLiveOrdersAdmin = ({ limit = 12, locationId } = {}) => {
  const params = { limit };
  if (locationId != null) params.locationId = locationId;
  return apiClient.get("/admin/orders/live", { params }).then((r) => r.data);
};

export const getAdminOrder = (id, locationId) => {
  const params = locationId != null ? { locationId } : undefined;
  return apiClient.get(`/admin/orders/${id}`, params ? { params } : undefined).then((r) => r.data);
};

export const getOrderSupportRequests = (orderId, locationId) => {
  const params = locationId != null ? { locationId } : undefined;
  return apiClient
    .get(`/admin/orders/${orderId}/support-requests`, params ? { params } : undefined)
    .then((r) => r.data);
};

export const resolveOrderSupportRequest = (orderId, requestId, locationId) => {
  const params = locationId != null ? { locationId } : undefined;
  return apiClient
    .post(
      `/admin/orders/${orderId}/support-requests/${requestId}/resolve`,
      undefined,
      params ? { params } : undefined
    )
    .then((r) => r.data);
};

export const completeManualRefund = (orderId, reference, locationId) => {
  const params = locationId != null ? { locationId } : undefined;
  return apiClient
    .post(
      `/admin/orders/${orderId}/refund/manual-complete`,
      { reference },
      params ? { params } : undefined
    )
    .then((r) => r.data);
};

export const retryEscalatedRefund = (orderId, locationId) => {
  const params = locationId != null ? { locationId } : undefined;
  return apiClient
    .post(`/admin/orders/${orderId}/refund/retry`, undefined, params ? { params } : undefined)
    .then((r) => r.data);
};

export const downloadAdminInvoice = (orderId) =>
  apiClient.get(`/admin/orders/${orderId}/invoice`, { responseType: "blob" }).then((r) => r.data);

export const updateAdminOrder = (id, data, locationId) => {
  const config = locationId != null ? { params: { locationId } } : undefined;
  return apiClient.patch(`/admin/orders/${id}`, data, config).then((r) => r.data);
};

export const updateOrderStatusAdmin = (id, data, locationId) => {
  const config = locationId != null ? { params: { locationId } } : undefined;
  return apiClient.patch(`/admin/orders/${id}/status`, data, config).then((r) => r.data);
};

/** Kitchen: one item of an order is done, or not after all. */
export const setOrderItemReady = (orderId, lineId, value, locationId) =>
  apiClient.patch(`/admin/orders/${orderId}/items/${lineId}/ready`, null, { params: { value, ...(locationId != null && { locationId }) } }).then((r) => r.data);

// ── Pre-Order Services ────────────────────────────────────────────────────────

export const getAdminPreOrders = ({
  page = 0,
  size = 20,
  status,
  query,
  scheduledFrom,
  scheduledTo,
  locationId,
} = {}) => {
  const params = { page, size };
  if (status) params.status = status;
  if (query) params.query = query;
  if (scheduledFrom) params.scheduledFrom = scheduledFrom;
  if (scheduledTo) params.scheduledTo = scheduledTo;
  if (locationId != null) params.locationId = locationId;
  return apiClient.get("/admin/pre-orders", { params }).then((r) => r.data);
};

export const getAdminPreOrderDashboard = ({ upcomingLimit = 12, locationId } = {}) => {
  const params = { upcomingLimit };
  if (locationId != null) params.locationId = locationId;
  return apiClient
    .get("/admin/pre-orders/dashboard", { params })
    .then((r) => r.data);
};

export const acceptPreOrder = (id, note, locationId) => {
  const config = locationId != null ? { params: { locationId } } : undefined;
  return apiClient
    .post(`/admin/pre-orders/${id}/accept`, note ? { note } : undefined, config)
    .then((r) => r.data);
};

export const updatePreOrder = (id, data, locationId) => {
  const config = locationId != null ? { params: { locationId } } : undefined;
  return apiClient.patch(`/admin/pre-orders/${id}`, data, config).then((r) => r.data);
};

export const createAdminPreOrder = (data) =>
  apiClient.post("/admin/pre-orders", data).then((r) => r.data);

export const createPreOrder = (data) =>
  apiClient.post("/orders/pre-order", data).then((r) => r.data);

// Public — no auth required (used on customer-facing menu)
export const getPreOrderItems = (locationId) =>
  apiClient.get("/orders/pre-order/items", {params:locationId ? {locationId} : undefined}).then((r) => r.data);

// Admin — requires ROLE_ADMIN
export const getAdminPreOrderItems = (locationId) =>
  apiClient.get("/admin/pre-orders/available-items", { params: { locationId } }).then((r) => r.data);

export const getPreOrderSchedule = (locationId, date) =>
  apiClient.get("/orders/pre-order/schedule", {params: {locationId, ...(date ? {date} : {})}}).then(r=>r.data);
export const getKitchenPreOrders = (locationId, date) =>
  apiClient.get("/admin/pre-orders/kitchen", {params:{locationId,date}}).then(r=>r.data);
export const rescheduleMyPreOrder = (id, scheduledAt) =>
  apiClient.patch(`/orders/${id}/pre-order/schedule`, {scheduledAt}).then(r=>r.data);
export const rescheduleAdminPreOrder = (id, locationId, scheduledAt) =>
  apiClient.patch(`/admin/pre-orders/${id}/schedule`, {scheduledAt}, {params:{locationId}}).then(r=>r.data);
export const getPreOrderRules = (locationId) =>
  apiClient.get("/admin/pre-orders/rules", {params:{locationId}}).then(r=>r.data);
export const updatePreOrderRules = (locationId, rules) =>
  apiClient.patch("/admin/pre-orders/rules", rules, {params:{locationId}}).then(r=>r.data);
export const getPreOrderMealPeriods = (locationId) =>
  apiClient.get("/admin/pre-orders/meal-periods", {params:{locationId}}).then(r=>r.data);
export const updatePreOrderMealPeriods = (locationId, periods) =>
  apiClient.put("/admin/pre-orders/meal-periods", periods, {params:{locationId}}).then(r=>r.data);

// ── Payment Config ────────────────────────────────────────────────────────────

/** Public: where a PhonePe payment stands, read back from PhonePe by the server. */
export const getPhonePePayment = (reference) =>
  apiClient.get(`/api/payment/phonepe/${encodeURIComponent(reference)}`).then((r) => r.data);

/** Public — returns { razorpayEnabled, phonepeEnabled, walletEnabled, payAtStallEnabled } */
export const getPaymentConfig = (locationId) =>
  apiClient.get("/api/payment/config", { params: locationId ? { locationId } : undefined }).then((r) => r.data);

/** Admin — returns { payAtStallEnabled, razorpayEnabled } */
export const getAdminSettings = (locationId) =>
  apiClient.get("/admin/settings", { params: { locationId } }).then((r) => r.data);

/** Super admin: switch one payment method on or off for a location. */
export const adminSetPaymentMethod = (method, locationId, enabled) =>
  apiClient.patch(`/admin/settings/${method}`, { enabled }, { params: { locationId } }).then((r) => r.data);
