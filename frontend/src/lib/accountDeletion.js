const ACCOUNT_DELETION_MESSAGES = {
  invalid_password: "The password you entered is incorrect.",
  active_orders_exist:
    "You have an order that is still in progress. Once it is completed or cancelled, you can delete your account.",
  wallet_balance_remaining:
    "Your wallet still has a balance. Use it on an order or contact support before deleting your account.",
  staff_account_requires_support:
    "Staff accounts cannot be deleted from the app. Please contact support.",
  invalid_otp: "That code didn't match. Check it and try again.",
  invalid_or_expired_otp: "That code has expired. Request a new one.",
  too_many_verification_attempts: "Too many wrong codes. Request a new one.",
  resend_cooldown: "We've just sent a code. Wait a minute before asking for another.",
  too_many_requests: "You've asked for several codes. Please try again in an hour.",
  code_delivery_failed: "We couldn't send a WhatsApp code right now. Please try again shortly.",
};

export const DEFAULT_ACCOUNT_DELETION_ERROR =
  "We could not delete your account right now. Please try again or contact support.";

export function getAccountDeletionErrorMessage(error) {
  const code = error?.response?.data?.error;
  return ACCOUNT_DELETION_MESSAGES[code] || DEFAULT_ACCOUNT_DELETION_ERROR;
}
