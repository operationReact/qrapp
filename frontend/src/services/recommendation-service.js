import { apiClient } from "./index";
import { getEffectiveLocationId } from "@/lib/activeLocationStore";

const getActiveLocationId = () =>
  getEffectiveLocationId();

// ── Public cart recommendations ───────────────────────────────────────────────

/**
 * Get cart-based recommendations using the 6-level priority engine.
 * @param {{ itemIds: number[], categoryIds: number[], cartTotal: number, maxResults?: number }} payload
 */
export const getCartRecommendations = (payload) =>
  apiClient.post("/api/recommendations/cart", payload).then((r) => r.data);

const EMPTY_CART_SUGGESTIONS = { meal: null, bundle: null, suggestions: [] };

/**
 * Single contextual cart upsell query. Legacy slots are kept for API compatibility.
 * Errors resolve to an empty result so the cart still works.
 *
 * @param {{ cartItemIds: number[], categoryIds?: number[], cartTotal?: number, maxResults?: number, locationId?: number }} payload
 * @returns {Promise<{meal, bundle, suggestions: Array}>}
 */
export const getCartSuggestions = (payload) =>
  apiClient
    .post("/api/cart/suggestions", payload)
    .then((r) => r.data ?? EMPTY_CART_SUGGESTIONS)
    .catch(() => EMPTY_CART_SUGGESTIONS);

/**
 * Records a VIEWED or ACCEPTED event for a cart suggestion. Fire-and-forget:
 * callers should not await it or block the ordering flow on failure.
 * @param {{ restaurantId: number, sourceItemId: number, recommendedItemId: number, ruleId: number, interactionType: "VIEWED"|"ACCEPTED" }} payload
 */
export const trackRecommendationInteraction = (payload) =>
  apiClient.post("/api/recommendations/interactions", payload).then((r) => r.data);

// ── Admin: L2 Auto Suggestions ────────────────────────────────────────────────

export const fetchAllSuggestions = (locationId) =>
  apiClient.get("/api/admin/growth/suggestions", { params: { locationId } }).then((r) => r.data);

export const fetchPendingSuggestions = (locationId) =>
  apiClient.get("/api/admin/growth/suggestions/pending", { params: { locationId } }).then((r) => r.data);

export const fetchPendingCount = (locationId) =>
  apiClient.get("/api/admin/growth/suggestions/count", { params: { locationId } }).then((r) => r.data);

export const reviewSuggestion = (id, action, locationId = getActiveLocationId()) =>
  apiClient.post(`/api/admin/growth/suggestions/${id}/review`, { action }, { params: { locationId } }).then((r) => r.data);

export const bulkReviewSuggestions = (ids, action, locationId = getActiveLocationId()) =>
  apiClient.post("/api/admin/growth/suggestions/bulk-review", { ids, action }, { params: { locationId } }).then((r) => r.data);

export const triggerCoOccurrenceScheduler = () =>
  apiClient.post("/api/admin/growth/suggestions/run-scheduler").then((r) => r.data);

// ── Admin: Cart Recommendation Rules ─────────────────────────────────────────

export const fetchRecommendationRules = (locationId) =>
  apiClient.get("/api/admin/recommendation-rules", { params: { locationId } }).then((r) => r.data);

export const createRecommendationRule = (data, locationId = getActiveLocationId()) =>
  apiClient.post("/api/admin/recommendation-rules", data, { params: { locationId } }).then((r) => r.data);

export const updateRecommendationRule = (id, data, locationId = getActiveLocationId()) =>
  apiClient.put(`/api/admin/recommendation-rules/${id}`, data, { params: { locationId } }).then((r) => r.data);

export const toggleRecommendationRule = (id, locationId = getActiveLocationId()) =>
  apiClient.patch(`/api/admin/recommendation-rules/${id}/toggle`, null, { params: { locationId } }).then((r) => r.data);

export const deleteRecommendationRule = (id, locationId = getActiveLocationId()) =>
  apiClient.delete(`/api/admin/recommendation-rules/${id}`, { params: { locationId } }).then((r) => r.data);

export const fetchRuleStats = (locationId) =>
  apiClient.get("/api/admin/recommendation-rules/stats", { params: { locationId } }).then((r) => r.data);


// Recorded interactions, not paid-order revenue.
export const fetchRecommendationAnalytics = (locationId) =>
  apiClient.get("/api/admin/growth/rec-analytics", {params:{restaurantId:locationId}}).then(r=>r.data);

export const fetchRecommendationPolicy = locationId =>
  apiClient.get("/api/admin/growth/recommendation-policy",{params:{locationId}}).then(r=>r.data);
export const saveRecommendationPolicy = (locationId,mode) =>
  apiClient.put("/api/admin/growth/recommendation-policy",{mode},{params:{locationId}}).then(r=>r.data);

export const fetchRecommendationBlocks = locationId =>
  apiClient.get("/api/admin/growth/recommendation-blocks",{params:{locationId}}).then(r=>r.data);
export const blockRecommendationPair = (locationId,sourceItemId,targetItemId) =>
  apiClient.post("/api/admin/growth/recommendation-blocks",{sourceItemId,targetItemId},{params:{locationId}}).then(r=>r.data);
export const unblockRecommendationPair = (locationId,sourceItemId,targetItemId) =>
  apiClient.delete("/api/admin/growth/recommendation-blocks",{params:{locationId,sourceItemId,targetItemId}}).then(r=>r.data);

export const setRecommendationEnabled = (locationId,enabled) =>
  apiClient.patch("/api/admin/growth/recommendation-policy/enabled",{enabled},{params:{locationId}}).then(r=>r.data);

export const fetchProductFamilies = locationId =>
  apiClient.get("/api/admin/growth/product-families",{params:{locationId}}).then(r=>r.data);
export const saveProductFamily = (locationId,itemId,family) =>
  apiClient.put("/api/admin/growth/product-families/"+itemId,{family},{params:{locationId}}).then(r=>r.data);

export const fetchFamilyRelationships = locationId =>
  apiClient.get("/api/admin/growth/family-relationships",{params:{locationId}}).then(r=>r.data);
export const saveFamilyRelationship = (locationId,from,to,decision) =>
  apiClient.put("/api/admin/growth/family-relationships",{from,to,decision},{params:{locationId}}).then(r=>r.data);
