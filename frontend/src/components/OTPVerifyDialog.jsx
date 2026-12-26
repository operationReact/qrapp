import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FieldNote } from "@/components/ui/form-notice";
import { Field, FieldGroup } from "@/components/ui/field";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { PencilSimpleLineIcon, ShieldCheckIcon, SpinnerIcon } from "@phosphor-icons/react";
import { extractApiError } from "@/lib/apiError";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import "@/styles/compact-recovery.css";

const OTP_LENGTH = 6;
const RESEND_COUNTDOWN = 30;

export default function OTPVerifyDialog({
  open,
  onOpenChange,
  phone,
  onVerified,
  onResend,
  verifyOtp,
  contactLabel = "mobile number",
  passwordRecovery = false,
  onCreateAccount,
}) {
  const [otp, setOtp] = useState("");
  const [countdown, setCountdown] = useState(RESEND_COUNTDOWN);
  const [error, setError] = useState(null);
  const [prevOpen, setPrevOpen] = useState(open);

  const verifyMutation = useMutation({
    mutationFn: ({ phone, otp }) => verifyOtp({ phone, otp }),
    onSuccess: (data) => onVerified?.(data),
  });

  const resendMutation = useMutation({
    mutationFn: () => onResend?.(),
    onSuccess: () => {
      setError(null);
      setCountdown(RESEND_COUNTDOWN);
    },
  });

  if (open !== prevOpen) {
    setPrevOpen(open);
    setOtp("");
    setCountdown(RESEND_COUNTDOWN);
    setError(null);
  }

  useEffect(() => {
    if (!open) return undefined;
    const id = setInterval(() => setCountdown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [open]);

  const mutationError = verifyMutation.isError
    ? getOtpError(verifyMutation.error, "That code didn’t work. Check it and try again.", contactLabel)
    : resendMutation.isError
      ? getOtpError(resendMutation.error, "We couldn’t resend the code. Please try again.", contactLabel)
      : null;
  const displayError = error ?? mutationError;

  function handleOtpChange(value) {
    setOtp(value);
    setError(null);
    if (verifyMutation.isError) verifyMutation.reset();
    if (resendMutation.isError) resendMutation.reset();
  }

  function getOtpError(error, fallback, contactLabel) {
    const code = error?.response?.data;
    if (code === "invalid_phone_number") return "Enter a valid " + contactLabel + ".";
    if (code === "phone_taken") return "This " + contactLabel + " is already registered.";
    if (passwordRecovery) {
      const status = error?.response?.status;
      if (status === 429) return "Please wait a little before requesting another code.";
      if (status === 400 && verifyMutation.isError) return "That code isn’t right, or it has expired. Check it, or ask for a new one.";
      return fallback;
    }
    return extractApiError(error, fallback);
  }

  function handleVerify() {
    if (otp.length !== OTP_LENGTH) return;
    const fullPhone = phone?.startsWith("+91") ? phone : "+91" + phone;
    verifyMutation.mutate({ phone: fullPhone, otp });
  }

  function handleResend() {
    resendMutation.mutate();
  }

  function handleBack() {
    onOpenChange?.(false);
  }

  const isVerifying = verifyMutation.isPending;
  const isResending = resendMutation.isPending;
  const canVerify = otp.length === OTP_LENGTH && !isVerifying;
  const showResendButton = countdown === 0 && !isResending;
  const destination = phone?.startsWith("+") ? phone : "+91 " + phone;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className={"auth-otp-dialog sm:max-w-[27rem]" + (passwordRecovery ? " auth-otp-dialog--recovery" : "")}>
        <DialogHeader className="auth-otp-header">
          <span className="auth-otp-badge" aria-hidden="true"><ShieldCheckIcon weight="fill" size={22} /></span>
          <div className="auth-otp-heading">
            <span className="auth-otp-eyebrow">SECURE VERIFICATION</span>
            <DialogTitle className="auth-otp-title">{passwordRecovery ? "Verify your WhatsApp number" : "Verify your number"}</DialogTitle>
            <DialogDescription className="auth-otp-description">
              {passwordRecovery ? "If your number is registered, you’ll receive a verification code on WhatsApp." : <>Enter the 6-digit code sent to your {contactLabel}</>}
              <strong>{destination}</strong>
            </DialogDescription>
          </div>
        </DialogHeader>

        {onCreateAccount && <p className="auth-recovery-inline">
          <span>New to Bro &amp; Bro?</span>{" "}
          <Button type="button" variant="link" className="auth-recovery-create" disabled={isVerifying || isResending} onClick={onCreateAccount}>Create an account</Button>
        </p>}
        <FieldGroup className="auth-otp-field-group">
          <Field data-invalid={!!displayError} className="auth-otp-field">
            <div className="auth-otp-code-label">Verification code</div>
            <InputOTP
              pattern={REGEXP_ONLY_DIGITS}
              value={otp}
              onChange={handleOtpChange}
              maxLength={OTP_LENGTH}
              inputMode="numeric"
              autoComplete="one-time-code"
              enterKeyHint="done"
              aria-label="6-digit verification code"
              aria-invalid={!!displayError}
              aria-describedby={displayError ? "otp-error" : undefined}
              containerClassName="auth-otp-input"
            >
              <InputOTPGroup className="auth-otp-slots">
                {Array.from({ length: OTP_LENGTH }).map((_, index) => (
                  <InputOTPSlot key={index} index={index} className="auth-otp-slot" />
                ))}
              </InputOTPGroup>
            </InputOTP>

            <FieldNote id="otp-error">{displayError}</FieldNote>

            <div className="auth-otp-resend">
              {showResendButton ? (
                <Button
                  variant="link"
                  size="sm"
                  disabled={isResending}
                  onClick={handleResend}
                  className="auth-otp-resend-button"
                >
                  Resend code
                </Button>
              ) : (
                <span>{isResending ? "Sending a new code…" : "Resend code in " + countdown + "s"}</span>
              )}
            </div>
          </Field>
        </FieldGroup>

        <DialogFooter className="auth-otp-footer">
          <Button variant="ghost" onClick={handleBack} disabled={isVerifying} type="button" className="auth-otp-edit">
            <PencilSimpleLineIcon size={16} aria-hidden="true" />
            <span>Edit number</span>
          </Button>
          <Button onClick={handleVerify} disabled={!canVerify} type="button" className="auth-otp-verify">
            {isVerifying && <SpinnerIcon data-icon="inline-start" />}
            <span>{isVerifying ? "Verifying…" : "Verify number"}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
