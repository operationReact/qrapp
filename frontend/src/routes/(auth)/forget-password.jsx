import { createFileRoute } from "@tanstack/react-router";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { requestPasswordResetOTP, verifyPasswordResetOTP, resetPassword } from "@/services/auth-service";
import { extractApiError } from "@/lib/apiError";
import { CaretLeftIcon, CheckCircleIcon, ShieldCheckIcon } from "@phosphor-icons/react";
import PasswordResetForm from "@/components/PasswordResetForm";
import OTPVerifyDialog from "@/components/OTPVerifyDialog";

export const Route = createFileRoute("/(auth)/forget-password")({
  component: function ForgetPassword() {
    const navigate = useNavigate();
    const [phone, setPhone] = useState("");
    const [isOtpDialogOpen, setIsOtpDialogOpen] = useState(false);
    const [error, setError] = useState(null);
    const [resetAuthorization, setResetAuthorization] = useState(null);
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const redirectTimerRef = useRef(null);

    const sendOtpMutation = useMutation({
      mutationFn: () => requestPasswordResetOTP(phone.startsWith("+91") ? phone : "+91" + phone),
      onSuccess: () => {
        setError(null);
        setIsOtpDialogOpen(true);
      },
      onError: (err) => setError(err?.response?.status === 429 ? "Please wait a little before asking for another code." : "Check your number and try again."),
    });

    const forgotPasswordMutation = useMutation({
      mutationFn: () => resetPassword({
        phone: phone.startsWith("+91") ? phone : "+91" + phone,
        resetAuthorization,
        newPassword,
      }),
      onSuccess: () => {
        toast.success("Password reset successfully");
        setIsOtpDialogOpen(false);
        setPhone("");
        setError(null);
        redirectTimerRef.current = setTimeout(() => navigate({ to: "/login" }), 1500);
      },
      onError: (err) => {
        setError(/authorization/i.test(extractApiError(err, "")) ? "Your code has expired. Go back and ask for a new one." : err?.response ? extractApiError(err, "Something went wrong on our side. Please try again.") : "Check your internet connection and try again.");
        setIsOtpDialogOpen(false);
      },
    });

    function handleResetSubmit(e) {
      e.preventDefault();
      if (newPassword !== confirmPassword) {
        setError("Type the same password in both boxes. They don’t match yet.");
        return;
      }
      setError(null);
      forgotPasswordMutation.mutate();
    }

    useEffect(() => () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    }, []);

    function handleSendOTP(e) {
      e.preventDefault();
      setError(null);
      sendOtpMutation.mutate();
    }

    function changeNumber() {
      setResetAuthorization(null);
      setNewPassword("");
      setConfirmPassword("");
      setError(null);
    }

    const step = resetAuthorization ? 2 : 1;

    return (
      <main className="auth-reset-page">
        <aside className="auth-reset-promo" aria-label="Bro & Bro account security">
          <div className="auth-reset-promo-content">
            <img src="/bro-logo.png" alt="Bro & Bro" className="auth-reset-logo" />
            <span className="auth-reset-eyebrow">BRO &amp; BRO FOOD COURT</span>
            <h1>A fresh start, with your favourite food.</h1>
            <p>Securely reset your password and get back to ordering for your workplace.</p>
            <div className="auth-reset-security-note">
              <ShieldCheckIcon size={20} weight="fill" aria-hidden="true" />
              <span>Your account stays protected with WhatsApp verification.</span>
            </div>
          </div>
          <div className="auth-reset-orbit auth-reset-orbit--one" aria-hidden="true" />
          <div className="auth-reset-orbit auth-reset-orbit--two" aria-hidden="true" />
        </aside>

        <section className="auth-reset-main">
          <div className="auth-reset-shell">
            <header className="auth-reset-topbar">
              <Link to="/" aria-label="Bro & Bro home">
                <img src="/bro-logo.png" alt="Bro & Bro" className="auth-reset-logo" />
              </Link>
              <Link to="/login" className="auth-reset-back">
                <CaretLeftIcon weight="bold" size={17} aria-hidden="true" />
                <span>Back to sign in</span>
              </Link>
            </header>

            <section className="auth-reset-card" aria-labelledby="auth-reset-title">
              <div className="auth-reset-card-heading">
                <span className="auth-reset-eyebrow">ACCOUNT RECOVERY</span>
                <h2 id="auth-reset-title">{step === 1 ? "Reset your password" : "Create a new password"}</h2>
                <p>{step === 1
                  ? "Verify your WhatsApp number and we’ll help you get back into your account."
                  : "Your number is verified. Choose a strong password to secure your account."}</p>
              </div>

              <div className="auth-reset-progress" aria-label={"Step " + step + " of 2"}>
                <div className={"auth-reset-progress-step " + (step === 1 ? "is-current" : "is-complete")}>
                  <span className="auth-reset-step-icon">{step === 1 ? "1" : <CheckCircleIcon weight="fill" size={18} />}</span>
                  <span>Verify number</span>
                </div>
                <div className={"auth-reset-progress-line" + (step === 2 ? " is-complete" : "")} />
                <div className={"auth-reset-progress-step" + (step === 2 ? " is-current" : "")}>
                  <span className="auth-reset-step-icon">2</span>
                  <span>New password</span>
                </div>
              </div>

              <PasswordResetForm
                phone={phone}
                onPhoneChange={setPhone}
                onSubmit={resetAuthorization ? handleResetSubmit : handleSendOTP}
                isPending={resetAuthorization ? forgotPasswordMutation.isPending : sendOtpMutation.isPending}
                error={error}
                resetting={!!resetAuthorization}
                newPassword={newPassword}
                confirmPassword={confirmPassword}
                onNewPasswordChange={setNewPassword}
                onConfirmPasswordChange={setConfirmPassword}
                onChangeNumber={changeNumber}
              />

              <p className="auth-reset-footer">
                Remember your password? <Link to="/login">Sign in</Link>
              </p>
            </section>
            <p className="auth-reset-privacy"><ShieldCheckIcon size={15} weight="fill" aria-hidden="true" /> Secure account recovery</p>
          </div>
        </section>

        <OTPVerifyDialog
          open={isOtpDialogOpen}
          onOpenChange={(next) => {
            if (!next) setIsOtpDialogOpen(false);
          }}
          phone={phone}
          passwordRecovery
          onCreateAccount={() => { setIsOtpDialogOpen(false); navigate({ to: "/register" }); }}
          verifyOtp={verifyPasswordResetOTP}
          onVerified={(data) => {
            setResetAuthorization(data.resetAuthorization);
            setIsOtpDialogOpen(false);
            setError(null);
          }}
          onResend={() => sendOtpMutation.mutateAsync()}
        />
      </main>
    );
  },
});
