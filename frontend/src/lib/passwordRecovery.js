// The recovery request deliberately returns the same response for unknown and registered numbers.
export const RECOVERY_NOTICE = "If your WhatsApp number is registered, you’ll receive a 6-digit verification code.";
export const RECOVERY_HELP = "Didn’t receive a code? Check your number or create a customer account if you’re new. Partners and vendors can contact their administrator.";
export function passwordRecoveryError(error,stage="request"){
 const status=error?.response?.status;
 if(status===429)return "Please wait a moment before requesting another code.";
 if(status===503)return "WhatsApp verification is temporarily unavailable. Please try again shortly.";
 if(!error?.response)return "Unable to connect. Check your internet connection and try again.";
 if(stage==="verify")return "That code is invalid or expired. Check the code or request a new one.";
 return "We couldn’t complete your request. Check your WhatsApp number and try again.";
}
