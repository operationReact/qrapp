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
import { Field, FieldError, FieldGroup } from "@/components/ui/field";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { PencilSimpleLineIcon, ShieldCheckIcon, SpinnerIcon } from "@phosphor-icons/react";
import { extractApiError } from "@/lib/apiError";
import { REGEXP_ONLY_DIGITS } from "input-otp";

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
      if (status === 400 && verifyMutation.isError) return "That code is incorrect or has expired. Check your number or request a new code.";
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
      <DialogContent showCloseButton={false} className="auth-otp-dialog sm:max-w-[27rem]">
        <DialogHeader className="auth-otp-header">
          <span className="auth-otp-badge" aria-hidden="true"><ShieldCheckIcon weight="fill" size={22} /></span>
          <div className="auth-otp-heading">
            <span className="auth-otp-eyebrow">SECURE VERIFICATION</span>
            <DialogTitle className="auth-otp-title">Verify your number</DialogTitle>
            <DialogDescription className="auth-otp-description">
              {passwordRecovery ? "If an account is registered with this number, you’ll receive a 6-digit code on WhatsApp." : <>Enter the 6-digit code sent to your {contactLabel}</>}
              <strong>{destination}</strong>
            </DialogDescription>
          </div>
        </DialogHeader>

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
              containerClassName="auth-otp-input"
            >
              <InputOTPGroup className="auth-otp-slots">
                {Array.from({ length: OTP_LENGTH }).map((_, index) => (
                  <InputOTPSlot key={index} index={index} className="auth-otp-slot" />
                ))}
              </InputOTPGroup>
            </InputOTP>

            {displayError && <FieldError className="auth-otp-error">{displayError}</FieldError>}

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

        {passwordRecovery && <div className="auth-recovery-help rounded-xl border border-border bg-muted/40 p-3 text-sm" role="note">
          <p className="font-semibold text-foreground">Didn't receive a code?</p>
          <p className="mt-1 text-muted-foreground">Check your WhatsApp number. If you don't have a Bro &amp; Bro account yet, you can create one below.</p>
          {onCreateAccount && <Button type="button" variant="link" className="mt-1 h-auto p-0" onClick={onCreateAccount}>Create an account</Button>}
        </div>}
        {passwordRecovery && <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700" role="note">
          <p className="font-semibold">Not receiving a code?</p>
          <p className="mt-1 leading-relaxed">Check your WhatsApp number. If you haven't registered with Bro &amp; Bro yet, create an account to get started.</p>
          <Button type="button" variant="link" className="mt-1 h-auto p-0 font-semibold" disabled={isVerifying || isResending} onClick={onCreateAccount}>Create an account</Button>
        </div>}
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
