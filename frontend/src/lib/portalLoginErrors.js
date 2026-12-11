const OPERATOR_ROLES = ["SUPER_ADMIN","ADMIN","MANAGER","KITCHEN_STAFF","OPERATOR_ADMIN","OPERATOR_STAFF"];
export function allowsPortal(user, portal) {
  if (!user || !portal) return false;
  const role = user.role || (user.isSuperUser ? "SUPER_ADMIN" : user.isAdmin ? "ADMIN" : "CUSTOMER");
  if (portal === "partner") return ["PARTNER_ADMIN","PARTNER_USER"].includes(role);
  if (portal === "operator") return OPERATOR_ROLES.includes(role);
  if (portal === "vendor") return role === "VENDOR";
  return portal === "customer" && role === "CUSTOMER";
}
export function describeLoginError(error, portal) {
  const status = error?.response?.status;
  const data = error?.response?.data;
  const code = typeof data === "string" ? data : data?.code || data?.error || data?.message;
  const portalName = portal === "partner" ? "Corporate Partner Portal" : portal === "vendor" ? "Supplier Portal" : portal === "operator" ? "Operator Portal" : "selected sign-in option";
  if (code === "portal_access_denied" && status === 403)
    return {code, message: portal === "customer" ? "Customer Login is only for customer accounts. Administrators and staff must use Operator Login. Partners and suppliers should use their own sign-in option." : "Your account is not authorized to access the "+portalName+". Choose the appropriate sign-in option."};
  if (code === "account_inactive" && status === 403)
    return {code, message: "Your account is inactive. Contact your Bro & Bro administrator."};
  if (status === 429) return {code:"rate_limited",message:"Too many sign-in attempts. Please wait and try again."};
  if (status === 401 || code === "invalid_credentials") return {code:"invalid_credentials",message:"WhatsApp number or password is incorrect. Check your details and try again."};
  if (code === "invalid_phone") return {code,message:"Enter a valid 10-digit Indian mobile number."};
  if (code === "missing_credentials") return {code,message:"Enter your WhatsApp number and password."};
  if (code === "invalid_portal") return {code,message:"Choose a valid sign-in option."};
  if (status === 403) return {code:"access_denied",message:"Access is not permitted. Contact your administrator if you need assistance."};
  if (!error?.response) return {code:"network_error",message:"Unable to connect. Check your internet connection and try again."};
  if (status >= 500) return {code:"sign_in_unavailable",message:"Sign-in is temporarily unavailable. Please try again later."};
  return {code:"sign_in_failed",message:"Unable to sign in. Check your details and try again."};
}
