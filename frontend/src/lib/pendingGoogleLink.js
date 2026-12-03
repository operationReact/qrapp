// Provider link tickets remain in memory only. They are not customer sessions.
export const SOCIAL_LINK_TTL_MS = 60 * 60 * 1000;
let pending = null;
export const rememberGoogleLink = (value) => { pending = value?.ticket ? {...value, expiresAt: Date.now()+SOCIAL_LINK_TTL_MS} : null; };
export const getPendingGoogleLink = () => {
  if (pending && pending.expiresAt <= Date.now()) pending = null;
  return pending;
};
export const clearPendingGoogleLink = () => { pending = null; };
