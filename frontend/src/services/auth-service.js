import { apiClient } from "./index";

export const loginUser = (credentials) =>
  apiClient.post("/auth/login", credentials).then((r) => r.data);

export const getCurrentUser = () =>
  apiClient.get("/auth/me").then((r) => r.data);

/** The levels on offer now, and how much this customer's completed orders add up to. */
export const getMilestoneProgress = () =>
  apiClient.get("/auth/me/milestone-progress").then((r) => r.data);

export const getMilestoneCoupons = () =>
  apiClient.get("/auth/me/milestones").then((r) => r.data);

export const updateCurrentUser = (data) =>
  apiClient.put("/auth/me", data).then((r) => r.data);

// Confirmed with either { password } or { otp } from requestAccountDeletionCode.
export const deleteCurrentUser = (confirmation) =>
  apiClient.delete("/auth/me", { data: confirmation }).then((r) => r.data);

export const requestAccountDeletionCode = () =>
  apiClient.post("/auth/me/deletion-code").then((r) => r.data);

export const registerUser = (data) =>
  apiClient.post("/auth/register", data).then((r) => r.data);

export const requestRegistrationOTP = ({
  phone, password, name, dateOfBirth, specialDate, specialDayType, specialDayCustomLabel,
  defaultLocationId, customerCompanyId, termsAccepted, googleLinkTicket,
}) =>
  apiClient.post("/auth/register/request-otp", {
    phoneNumber: phone,
    password,
    name,
    ...(dateOfBirth ? { dateOfBirth } : {}),
    ...(specialDate ? { specialDate } : {}),
    ...(specialDayType ? { specialDayType } : {}),
    ...(specialDayType === "Other" && specialDayCustomLabel?.trim()
      ? { specialDayCustomLabel: specialDayCustomLabel.trim() }
      : {}),
    ...(defaultLocationId != null ? { defaultLocationId } : {}),
    customerCompanyId,
    termsAccepted,
    googleLinkTicket,
  }).then((r) => r.data);

export const verifyRegistrationOTP = ({ phone, otp, googleLinkTicket }) =>
  apiClient.post("/auth/register/verify-otp", { phoneNumber: phone, otp, googleLinkTicket }).then((r) => r.data);

export const requestPasswordResetOTP = (phone) =>
  apiClient.post("/auth/password/forgot/request-otp", { phoneNumber: phone }).then((r) => r.data);

export const verifyPasswordResetOTP = ({ phone, otp }) =>
  apiClient.post("/auth/password/forgot/verify-otp", { phoneNumber: phone, otp }).then((r) => r.data);

export const resetPassword = ({ phone, resetAuthorization, newPassword }) =>
  apiClient.post("/auth/password/reset", { phoneNumber: phone, resetAuthorization, newPassword })
    .then((r) => r.data);

export const requestLoginOTP = (phone, googleLinkTicket) =>
  apiClient.post("/auth/login/request-otp", { phoneNumber: phone, googleLinkTicket }).then((r) => r.data);

export const verifyLoginOTP = ({ phone, otp, googleLinkTicket }) =>
  apiClient.post("/auth/login/verify-otp", { phoneNumber: phone, otp, googleLinkTicket }).then((r) => r.data);

export const getGoogleChallenge = () =>
  apiClient.post("/auth/google/challenge").then((r) => r.data);

export const exchangeGoogleCredential = ({ credential, nonce }) =>
  apiClient.post("/auth/google/exchange", { credential, nonce }).then((r) => r.data);

// Sign in with Apple. Mirrors the Google challenge/exchange contract so the
// frontend linking flow (ticket -> WhatsApp verification) is shared.
// Backend must implement:
//   POST /auth/apple/challenge -> { enabled, clientId, redirectUri, nonce, state, scope? }
//   POST /auth/apple/exchange  -> same result shape as Google exchange
//       ({ status: "signed_in", session } | { status: "mobile_verification_required", ticket, name })
export const getAppleChallenge = () =>
  apiClient.post("/auth/apple/challenge").then((r) => r.data);

export const exchangeAppleCredential = ({ code, idToken, nonce, state, user }) =>
  apiClient
    .post("/auth/apple/exchange", { code, idToken, nonce, state, user })
    .then((r) => r.data);
