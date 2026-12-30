import { apiClient } from "@/services";

const path = "/api/admin/operator-onboarding", slow = { timeout: 45000 }, data = response => response.data;
export const getOperatorInvites = () => apiClient.get(path).then(data);
export const getOperatorTerms = () => apiClient.get("/api/admin/operator-terms").then(data);
export const approveOperatorTerms = terms => apiClient.post("/api/admin/operator-terms", { ...terms, confirmed: true }).then(data);
export const getOperatorAgreementPdf = id => apiClient.get(`${path}/${id}/signed-agreement`, { responseType: "blob" }).then(data);
export const cancelOperatorInvite = id => apiClient.post(`${path}/${id}/revoke`).then(data);

/** Every step that makes a new link also emails it. When only the email fails the link still works, so it is handed back to share another way. */
async function emailed(made) {
  const { data: { id, token, activation } } = await made;
  try { await apiClient.post(`${path}/${id}/email`, { token }, slow); return { id, token, activation: Boolean(activation), sent: true }; } catch { return { id, token, activation: Boolean(activation), sent: false }; }
}
export const inviteOperator = payload => emailed(apiClient.post(path, payload));
export const sendOperatorLinkAgain = (id, payload) => emailed(apiClient.post(`${path}/${id}/reissue`, payload));
export const askOperatorToCorrect = (id, note) => emailed(apiClient.post(`${path}/${id}/request-changes`, { note }));
export const approveOperator = (id, payload) => emailed(apiClient.post(`${path}/${id}/approve`, payload));
export const getOperatorBank = id => apiClient.get(`${path}/${id}/bank`).then(data);
export const saveOperatorBank = (id, bank) => apiClient.post(`${path}/${id}/bank`, bank).then(data);
export const verifyOperatorBank = id => apiClient.post(`${path}/${id}/bank/verify`, { reference: "Checked in the app before approval" }).then(data);
