import { apiClient } from "@/services";

const path = "/api/admin/operator-onboarding", slow = { timeout: 45000 }, data = response => response.data;
export const getOperatorInvites = () => apiClient.get(path).then(data);
export const getOperatorTerms = () => apiClient.get("/api/admin/operator-terms").then(data);
export const approveOperatorTerms = terms => apiClient.post("/api/admin/operator-terms", { ...terms, confirmed: true }).then(data);
export const getOperatorAgreementPdf = id => apiClient.get(`${path}/${id}/signed-agreement`, { responseType: "blob" }).then(data);
export const cancelOperatorInvite = id => apiClient.post(`${path}/${id}/revoke`).then(data);

/** The animation in their emails carries their name, so it is drawn here first. Without it the email has our usual one, so a failure never stops an email. */
async function drawn(id, name, onProgress = () => {}) {
  try {
    const [{ drawFilms, operatorMadeFrom }, { operatorTheme }] = await Promise.all([import("@/lib/partnerFilm"), import("@/lib/partnerScene")]), madeFrom = operatorMadeFrom(name);
    if ((await apiClient.get(`${path}/${id}/art`).then(data)).madeFrom === madeFrom) return;
    const films = await drawFilms(operatorTheme(name), value => onProgress(Math.min(99, Math.round(value * 100)))), form = new FormData();
    form.append("madeFrom", madeFrom); for (const [film, file] of Object.entries(films)) form.append(film, file, `${film}.gif`);
    await apiClient.post(`${path}/${id}/art`, form, { timeout: 60000 });
  } catch { /* The usual animation is used. */ } finally { onProgress(null); }
}
/** Every step that makes a new link also emails it. When only the email fails the link still works, so it is handed back to share another way. */
async function emailed(made, { name, onProgress, reply } = {}) {
  const { data: { id, token, activation } } = await made;
  if (name) await drawn(id, name, onProgress);
  try { await apiClient.post(`${path}/${id}/email`, reply ? { token, reply } : { token }, slow); return { id, token, activation: Boolean(activation), sent: true }; } catch { return { id, token, activation: Boolean(activation), sent: false }; }
}
/** onProgress: how much of the animation is drawn, as a percentage, then null. */
export const inviteOperator = (payload, onProgress) => emailed(apiClient.post(path, payload), { name: payload.businessName, onProgress });
export const sendOperatorLinkAgain = (id, payload, onProgress) => emailed(apiClient.post(`${path}/${id}/reissue`, payload), { name: payload?.businessName, onProgress });
export const getOperatorSuggestions = id => apiClient.get(`${path}/${id}/suggestions`).then(data);
export const answerOperatorSuggestions = (id, payload) => emailed(apiClient.post(`${path}/${id}/suggestions`, payload), { reply: true });
export const askOperatorToCorrect = (id, note) => emailed(apiClient.post(`${path}/${id}/request-changes`, { note }));
export const approveOperator = (id, payload) => emailed(apiClient.post(`${path}/${id}/approve`, payload));
export const getOperatorBank = id => apiClient.get(`${path}/${id}/bank`).then(data);
export const saveOperatorBank = (id, bank) => apiClient.post(`${path}/${id}/bank`, bank).then(data);
export const verifyOperatorBank = id => apiClient.post(`${path}/${id}/bank/verify`, { reference: "Checked in the app before approval" }).then(data);
