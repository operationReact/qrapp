import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { setUserAuth } from "@/services";
import { loginUser, requestLoginOTP, verifyLoginOTP } from "@/services/auth-service";
import OTPVerifyDialog from "@/components/OTPVerifyDialog";
import GoogleCustomerSignIn from "@/components/GoogleCustomerSignIn";
import AppleCustomerSignIn from "@/components/AppleCustomerSignIn";
import { normalizeIndianMobileInput } from "@/lib/authRegistrationFlow";
import { getPendingGoogleLink, rememberGoogleLink, clearPendingGoogleLink } from "@/lib/pendingGoogleLink";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldLabel,
} from "@/components/ui/field";
import { CaretLeftIcon, WhatsappLogoIcon } from "@phosphor-icons/react";
import { PasswordInput } from "@/components/ui/password-input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { RegistrationPurposeControl } from "@/components/registration-purpose-control";
import { useAuth } from "@/context/AuthContext";
import { extractApiError } from "@/lib/apiError";
import { canAccessAdmin } from "@/lib/roles";
import { getSafeRedirect } from "@/lib/safeRedirect";

export const Route = createFileRoute("/(auth)/login")({
  component: function UserLogin() {
    const { setUser } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const from = getSafeRedirect(location.state?.from);

    const [identifier, setIdentifier] = useState(() => location.state?.socialLinkPhone || "");
    const [password, setPassword] = useState("");
    
    const [otpOpen, setOtpOpen] = useState(false);
    const [googleLink, setGoogleLink] = useState(() => getPendingGoogleLink());
    const existingAccountLinkPhone = location.state?.socialLinkPhone;
    useEffect(() => {
      if (!googleLink || existingAccountLinkPhone) return;
      navigate({ to: "/register", replace: true, state: from ? { from } : undefined });
    }, [googleLink, existingAccountLinkPhone, navigate, from]);
    const [linkWarning, setLinkWarning] = useState(null);
    const [googleAvailable, setGoogleAvailable] = useState(false);
    const [appleAvailable, setAppleAvailable] = useState(false);
    const [phoneError, setPhoneError] = useState(null);

    const firstFormField = useRef(null);

    const [noToken, setNoToken] = useState(false);
    const [loginError, setLoginError] = useState(null);

    const completeLogin = (data) => {
        if (data.googleLinkFailed) {
          clearPendingGoogleLink();
          setGoogleLink(null);
          setOtpOpen(false);
          setLinkWarning({ ...data, googleLinkFailed: false });
          return;
        }
        clearPendingGoogleLink();
        if (!data.token) {
          setNoToken(true);
          setLoginError(null);
          return;
        }
        setUserAuth(data.token);
        setUser({ ...data.user, token: data.token });
        if (!canAccessAdmin(data.user)) {
          const defaultLocation = data.user?.defaultLocation;
          const stored = (() => { try { return JSON.parse(localStorage.getItem("active-location") || "null"); } catch { return null; } })();
          if (defaultLocation?.id && !stored?.selectedByUser) {
            localStorage.setItem("active-location", JSON.stringify({ ...defaultLocation, selectedByUser: true }));
          }
        }
        if (data.mustChangePassword || data.user?.mustChangePassword) {
          window.location.assign("/change-password");
        } else if (from) {
          window.location.assign(from);
        } else {
          const role = data.user?.role || "";
          let target = "/";
          if (role.startsWith("PARTNER_")) target = "/partner";
          else if (role === "VENDOR") target = "/vendor";
          else if (canAccessAdmin(data.user)) target = "/admin";
          window.location.assign(target);
        }
    };
    const loginMutation = useMutation({
      mutationFn: loginUser,
      onError: (error) => {
        const code = error?.response?.data?.message ?? error?.response?.data;
        setLoginError(code === "invalid_credentials"
          ? "Phone number or password is incorrect. If you were using the original setup password, use Forgot password to verify your WhatsApp number and choose a new one."
          : extractApiError(error, "Unable to sign in. Check your details and try again."));
      },
      onSuccess: completeLogin,
    });
    const otpMutation = useMutation({
      mutationFn: () => requestLoginOTP(identifier, googleLink?.ticket),
      onSuccess: () => setOtpOpen(true),
      onError: () => setLoginError("Unable to send a verification code. Check your number or try again in a minute."),
    });
    const cancelGoogleLink = () => { clearPendingGoogleLink(); setGoogleLink(null); setLoginError(null); setNoToken(false); };
    const handleSocialResult = (provider, result) => {
      if (result.status === "signed_in") completeLogin(result.session);
      else if (result.status === "mobile_verification_required") {
        // A new provider identity is not an app session yet. Start account creation
        // so the customer selects a workplace and verifies their WhatsApp number
        // once before we create/link the account and issue the session.
        rememberGoogleLink({ ticket: result.ticket, name: result.name, provider });
        setLoginError(null);
        navigate({ to: "/register", state: from ? { from } : undefined });
      }
    };

    const submit = (e) => {
      e.preventDefault();
      setNoToken(false);
      setLoginError(null);
      setPhoneError(null);
      if (googleLink) {
        if (!/^[6-9]\d{9}$/.test(identifier)) {
          setPhoneError("Enter a valid 10-digit Indian mobile number.");
          return;
        }
        otpMutation.mutate();
      } else loginMutation.mutate({ phone: identifier, password });
    };

    return (
      <div className="auth-login-page">
        <aside className="auth-login-promo" aria-label="Bro & Bro">
          <div className="auth-login-promo-content">
            <img src="/bro-logo.png" alt="Bro & Bro" className="auth-login-logo" />
            <p className="auth-login-kicker">Workplace food, made better</p>
            <h1>Good food brings people together.</h1>
            <p className="auth-login-promo-copy">
              Order delicious meals for your workplace with the Bro & Bro experience.
            </p>
          </div>
        </aside>
        <main className="auth-login-main">
          <div className="auth-login-card">
            <header className="auth-login-mobile-header">
              <img src="/bro-logo.png" alt="Bro & Bro" className="auth-login-logo" />
              <Link to="/" className="auth-login-mobile-back">
                <CaretLeftIcon weight="bold" aria-hidden />
                <span>Back to locations</span>
              </Link>
            </header>
            <div className="auth-login-back">
            <Link
              className={buttonVariants({
                size: "xs",
                variant: "ghost",
                className: "",
              })}
              to="/"
              title="Back To Locations"
            >
              <CaretLeftIcon weight="bold" />
              <span>Back To Locations</span>
            </Link>
            </div>
            <div className="auth-login-heading">
              <p className="auth-login-kicker">Bro & Bro food court</p>
              <h1>Welcome back</h1>
              <p>Sign in to order from your food court.</p>
            </div>
            {(loginError || noToken) && (
              <div className="auth-login-error" role="alert" aria-live="polite">
                {noToken
                  ? "Sign in could not be completed because the server did not return a session."
                  : loginError || "Unable to sign in. Check your details and try again."}
              </div>
            )}
            {linkWarning && <div role="alert" className="auth-login-error">Your account could not be linked. Try signing in again or use your password. <button type="button" onClick={() => {setLinkWarning(null); cancelGoogleLink();}} className="auth-inline-retry">Return to sign-in</button></div>}
            {googleLink && <div className="auth-google-link-notice" role="status">Verify your WhatsApp number to connect your {googleLink.provider ?? "Google"} account. New customer? Create an account below.</div>}
            {!googleLink && <>
              <div className="auth-social-buttons">
                <GoogleCustomerSignIn
                  onResult={(result) => handleSocialResult("Google", result)}
                  onError={setLoginError}
                  onAvailabilityChange={setGoogleAvailable}
                />
                <AppleCustomerSignIn
                  onResult={(result) => handleSocialResult("Apple", result)}
                  onError={setLoginError}
                  onAvailabilityChange={setAppleAvailable}
                />
              </div>
              {(googleAvailable || appleAvailable) && (
                <p className="auth-login-separator auth-social-divider"><span>OR</span></p>
              )}
            </>}
            {googleLink && <button type="button" className="auth-inline-retry" onClick={cancelGoogleLink}>Back to password sign-in</button>}
            <form onSubmit={submit} className="auth-login-form">
              <section className={`auth-whatsapp-signin${googleLink ? " auth-whatsapp-signin--verify" : ""}`} aria-labelledby="auth-whatsapp-signin-title">
                <header className="auth-whatsapp-signin-heading">
                  <span className="auth-whatsapp-signin-icon" aria-hidden="true"><WhatsappLogoIcon weight="fill" size={19} /></span>
                  <div>
                    <h2 id="auth-whatsapp-signin-title">{googleLink ? "Verify your WhatsApp number" : "Sign in with WhatsApp"}</h2>
                    <p>{googleLink ? "Confirm your number to connect your account." : "Use your registered WhatsApp number and password."}</p>
                  </div>
                </header>
              <Field className="gap-2">
                <FieldLabel htmlFor="identifier">WhatsApp number</FieldLabel>
                <FieldContent>
                  <InputGroup className="auth-login-phone-field h-[52px] rounded-[14px] border-[#E6E0DB] bg-[#FFFCF9] shadow-none transition-[border-color,box-shadow]">
                    <InputGroupInput
                      ref={firstFormField}
                      value={identifier}
                      onChange={(e) => {
                        setIdentifier(normalizeIndianMobileInput(e.target.value));
                        setPhoneError(null);
                      }}
                      required
                      placeholder="10-digit mobile number"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      type="tel"
                      name="identifier"
                      id="identifier"
                      aria-invalid={!!phoneError}
                      aria-describedby={phoneError ? "identifier-error" : undefined}
                      className="h-full rounded-none border-0 bg-transparent px-3.5 py-0 text-[15px] font-medium text-[#77716D] shadow-none outline-none placeholder:text-[#77716D] placeholder:font-medium focus-visible:border-0 focus-visible:ring-0"
                    />
                    <InputGroupAddon align="inline-start" className="pl-3.5 pr-0 text-[#302824]">
                      <span className="auth-phone-prefix">+91</span>
                    </InputGroupAddon>
                  </InputGroup>
                  {phoneError && <p id="identifier-error" role="alert" className="auth-field-error">{phoneError}</p>}
                </FieldContent>
              </Field>
              {!googleLink && <>
              <Field className="gap-2">
                <FieldLabel htmlFor="password">Password</FieldLabel>
                <FieldContent>
                  <RegistrationPurposeControl
                    type="password"
                    label="Password"
                    className="[&>svg]:text-[#8E7670]"
                  >
                    <PasswordInput
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-[52px] rounded-[14px] border-[#E6E0DB] bg-[#FFFCF9] shadow-none transition-[border-color,box-shadow] [&>input]:h-full [&>input]:rounded-none [&>input]:border-0 [&>input]:bg-transparent [&>input]:py-0 [&>input]:text-[15px] [&>input]:font-medium [&>input]:text-[#77716D] [&>input]:shadow-none [&>input]:outline-none [&>input]:placeholder:text-[#77716D] [&>input]:placeholder:font-medium [&>input]:focus-visible:border-0 [&>input]:focus-visible:ring-0 [&>button]:mr-1 [&>button]:size-9"
                      required
                      name="password"
                      id="password"
                      autoComplete="current-password"
                      enterKeyHint="go"
                    />
                  </RegistrationPurposeControl>
                </FieldContent>
              </Field>
              <Link
                to="/forget-password"
                className={buttonVariants({
                  variant: "link",
                  size: "sm",
                  className:
                    "-mt-2 mr-0 ml-auto flex! w-fit justify-end text-[13px] font-medium",
                })}
              >
                Forgot password?
              </Link>
              </>}
              {googleLink && <p className="auth-field-hint">We’ll send a 6-digit code to verify your WhatsApp number and connect your {googleLink.provider ?? "Google"} account.</p>}
              <div className="auth-login-actions">
                <Button
                  type="submit"
                  size="lg"
                  className="auth-primary-action"
                  disabled={loginMutation.isPending || otpMutation.isPending || !!linkWarning}
                >
                  {googleLink ? (otpMutation.isPending ? "Sending code..." : "Verify WhatsApp number") : (loginMutation.isPending ? "Signing in..." : "Sign in")}
                </Button>
              </div>
              </section>
              <p className="auth-login-join">
                New to Bro & Bro?{" "}
                <Link to="/register" state={from ? { from } : undefined} className="auth-login-join-link">
                  Create an account
                </Link>
              </p>
            </form>
          </div>
        </main>
        <OTPVerifyDialog open={otpOpen} onOpenChange={setOtpOpen} phone={identifier} contactLabel="WhatsApp number" onVerified={completeLogin} verifyOtp={(args) => verifyLoginOTP({ ...args, googleLinkTicket: googleLink?.ticket })} onResend={() => requestLoginOTP(identifier, googleLink?.ticket)} />
      </div>
    );
  },
});
