import { FormNotice } from "@/components/ui/form-notice";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldLabel } from "@/components/ui/field";
import { PhoneInput } from "@/components/ui/phone-input";
import { PasswordInput } from "@/components/ui/password-input";
import { CaretRightIcon, WhatsappLogoIcon } from "@phosphor-icons/react";

export default function PasswordResetForm({
  phone,
  onPhoneChange,
  onSubmit,
  isPending,
  error,
  resetting,
  newPassword,
  confirmPassword,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onChangeNumber,
}) {
  return (
    <div className="auth-reset-form-wrap">
      <form onSubmit={onSubmit} className="auth-reset-form">
        {resetting ? (
          <div className="auth-reset-verified-number">
            <span className="auth-reset-whatsapp-icon"><WhatsappLogoIcon weight="fill" size={20} /></span>
            <div>
              <span className="auth-reset-field-overline">VERIFIED WHATSAPP NUMBER</span>
              <strong>{phone.startsWith("+91") ? phone : "+91 " + phone}</strong>
            </div>
            <button type="button" onClick={onChangeNumber} className="auth-reset-change-number">Change</button>
          </div>
        ) : (
          <Field className="auth-reset-field">
            <FieldLabel htmlFor="reset-phone">WhatsApp number</FieldLabel>
            <FieldContent>
              <PhoneInput id="reset-phone" name="phone" type="tel" inputMode="numeric"
                autoComplete="tel-national" value={phone}
                onChange={(e) => onPhoneChange(e.target.value)} required
                placeholder="10-digit mobile number" className="auth-reset-input" enterKeyHint="go" />
              <p className="auth-reset-hint">We’ll send a one-time 6-digit code to this number.</p>
            </FieldContent>
          </Field>
        )}

        {resetting && (
          <div className="auth-reset-password-fields">
            <Field className="auth-reset-field">
              <FieldLabel htmlFor="reset-new-password">New password</FieldLabel>
              <FieldContent>
                <PasswordInput id="reset-new-password" name="new-password" value={newPassword}
                  onChange={(e) => onNewPasswordChange(e.target.value)} required
                  autoComplete="new-password" enterKeyHint="next" placeholder="Enter a new password"
                  className="auth-reset-input auth-reset-password-input" />
              </FieldContent>
            </Field>
            <Field className="auth-reset-field">
              <FieldLabel htmlFor="reset-confirm-password">Confirm new password</FieldLabel>
              <FieldContent>
                <PasswordInput id="reset-confirm-password" name="confirm-password" value={confirmPassword}
                  onChange={(e) => onConfirmPasswordChange(e.target.value)} required
                  autoComplete="new-password" enterKeyHint="done" placeholder="Re-enter your new password"
                  className="auth-reset-input auth-reset-password-input" />
              </FieldContent>
            </Field>
          </div>
        )}

        {error && <FormNotice title={/match/.test(error) ? "Passwords don’t match" : resetting ? "Couldn’t update your password" : "Couldn’t send the code"}>{error}</FormNotice>}
        <Button type="submit" disabled={isPending} className="auth-reset-submit">
          <span>{isPending ? (resetting ? "Updating password…" : "Sending code…") : (resetting ? "Update password" : "Send WhatsApp code")}</span>
          {!isPending && <CaretRightIcon weight="bold" size={17} aria-hidden="true" />}
        </Button>
      </form>
    </div>
  );
}
