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
import { ArrowRight, Building2, Store, UtensilsCrossed } from "lucide-react";
import { PasswordInput } from "@/components/ui/password-input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { RegistrationPurposeControl } from "@/components/registration-purpose-control";
import { useAuth } from "@/context/AuthContext";
import { describeLoginError, allowsPortal } from "@/lib/portalLoginErrors";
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
    const [selectedPortal, setSelectedPortal] = useState(() =>
      getPendingGoogleLink() || location.state?.socialLinkPhone ? "customer" : null,
    );
    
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
    useEffect(() => {
      if (selectedPortal) firstFormField.current?.focus();
    }, [selectedPortal]);
    useEffect(() => {
      if (googleLink || location.state?.socialLinkPhone) setSelectedPortal("customer");
    }, [googleLink, location.state?.socialLinkPhone]);

    const [noToken, setNoToken] = useState(false);
    const [loginError, setLoginError] = useState(null);
    const [portalMismatch, setPortalMismatch] = useState(false);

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
        // Defence in depth for older API deployments; do not persist a mismatched session.
        if (!allowsPortal(data.user, selectedPortal)) {
          setPortalMismatch(true);
          setLoginError(describeLoginError({response:{status:403,data:{code:"portal_access_denied"}}},selectedPortal).message);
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
        const role = data.user?.role || "";
        if (data.mustChangePassword || data.user?.mustChangePassword) {
          window.location.assign("/change-password");
        } else if (role.startsWith("PARTNER_")) {
          window.location.assign("/partner");
        } else if (role === "VENDOR") {
          window.location.assign("/vendor");
        } else if (canAccessAdmin(data.user)) {
          window.location.assign("/admin");
        } else if (from) {
          window.location.assign(from);
        } else {
          window.location.assign("/");
        }
    };
    const loginMutation = useMutation({
      mutationFn: loginUser,
      onError: (error) => {
        const detail = describeLoginError(error, selectedPortal);
        setPortalMismatch(detail.code === "portal_access_denied");
        setLoginError(detail.message);
      },
      onSuccess: completeLogin,
    });
    const otpMutation = useMutation({
      mutationFn: () => requestLoginOTP(identifier, googleLink?.ticket),
      onSuccess: () => setOtpOpen(true),
      onError: () => setLoginError("Unable to send a verification code. Check your number or try again in a minute."),
    });
    const cancelGoogleLink = () => { clearPendingGoogleLink(); setGoogleLink(null); setLoginError(null); setNoToken(false); };
    const choosePortal = (portal) => {
      setLoginError(null);
      setNoToken(false);
      setLinkWarning(null);
      setPortalMismatch(false);
      setPassword("");
      setSelectedPortal(portal);
    };
    const backToAccess = () => {
      cancelGoogleLink();
      setPortalMismatch(false);
      setPassword("");
      setSelectedPortal(null);
      if (existingAccountLinkPhone) navigate({ to: "/login", replace: true });
    };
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
      setPortalMismatch(false);
      if (!/^[6-9]\d{9}$/.test(identifier)) {
        setPhoneError("Enter a valid 10-digit Indian mobile number.");
        return;
      }
      if (googleLink) otpMutation.mutate();
      else loginMutation.mutate({ phone: identifier, password, portal: selectedPortal });
    };

    if (!selectedPortal) {
      // Use the quieter, accessible tonal variants of our signature brand red.
      const brand = "#b42338";
      const focusClass = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4";
      const businessOptions = [
        { portal: "partner", title: "Corporate Partner", description: "Sales, reports and locations", Icon: Building2, tint: "#f2f2f7", ink: "#4b5067" },
        { portal: "vendor", title: "Supplier Vendor", description: "Invoices and payments", Icon: Store, tint: "#f4eee7", ink: "#805b38" },
      ];
      return (
        <main style={{ minHeight: "100dvh", boxSizing: "border-box", overflowX: "hidden", background: "#faf8f5", color: "#292422", padding: "max(18px, env(safe-area-inset-top)) 18px calc(24px + env(safe-area-inset-bottom))" }}>
          <div style={{ width: "100%", maxWidth: 440, margin: "0 auto", display: "flex", flexDirection: "column", gap: 12 }}>
            <header style={{ display: "flex", alignItems: "center", gap: 11, marginBottom: 10 }}>
              <img src="/bro-logo.png" alt="Bro & Bro" style={{ width: 48, height: 43, objectFit: "contain" }} />
              <span style={{ width: 1, height: 26, background: "#ded6d2" }} />
              <span style={{ fontSize: 11, fontWeight: 750, lineHeight: 1.35, letterSpacing: ".055em" }}>BRO &amp; BRO<br />FOOD COURT</span>
            </header>
            <section style={{ padding: "4px 0 6px" }}>
              <h1 style={{ margin: 0, fontSize: 26, lineHeight: 1.2, fontWeight: 750, letterSpacing: "-.035em" }}>Welcome to Bro &amp; Bro</h1>
              <p style={{ margin: "6px 0 0", color: "#6f6660", fontSize: 14, lineHeight: 1.5 }}>Choose how you want to continue.</p>
            </section>
            <button type="button" onClick={() => choosePortal("customer")} className={focusClass} style={{ display: "flex", flexDirection: "column", gap: 14, width: "100%", padding: 16, border: "1px solid #a82435", borderRadius: 18, background: "linear-gradient(130deg, #bb293d, #a91f34)", color: "#fff", boxShadow: "0 4px 12px rgba(95,30,39,.10)", textAlign: "left", cursor: "pointer", outlineColor: brand }}>
              <span style={{ display: "flex", alignItems: "center", gap: 12, width: "100%" }}>
                <span style={{ display: "grid", placeItems: "center", width: 48, height: 48, flexShrink: 0, borderRadius: 13, background: "rgba(255,255,255,.12)", border: "1px solid rgba(255,255,255,.28)" }}><UtensilsCrossed size={26} strokeWidth={1.8} /></span>
                <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 21, fontWeight: 750, lineHeight: 1.2 }}>Customer</span><span style={{ display: "block", marginTop: 4, fontSize: 13, lineHeight: 1.45 }}>Good food, made easy.</span></span>
                <ArrowRight size={21} style={{ flexShrink: 0 }} />
              </span>
              <span style={{ display: "block", borderTop: "1px solid rgba(255,255,255,.25)", paddingTop: 11, fontSize: 12, fontWeight: 550, lineHeight: 1.4 }}>Explore menus and order food</span>
            </button>
            <h2 style={{ margin: "12px 0 0", color: "#6f6660", fontSize: 11, fontWeight: 700, letterSpacing: ".09em", textTransform: "uppercase" }}>Business access</h2>
            {businessOptions.map(({ portal, title, description, Icon, tint, ink }) => (
              <button key={portal} type="button" onClick={() => choosePortal(portal)} className={focusClass} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 76, padding: 12, border: "1px solid #e6dfda", borderRadius: 14, background: "#fff", color: "#292422", textAlign: "left", boxShadow: "0 2px 6px rgba(45,32,25,.035)", cursor: "pointer", outlineColor: brand }}>
                <span style={{ display: "grid", placeItems: "center", width: 43, height: 43, flexShrink: 0, borderRadius: 11, background: tint, color: ink }}><Icon size={23} strokeWidth={1.75} /></span>
                <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 16, fontWeight: 700, lineHeight: 1.3 }}>{title}</span><span style={{ display: "block", marginTop: 4, fontSize: 12, lineHeight: 1.4, color: "#6f6660" }}>{description}</span></span>
                <ArrowRight size={18} style={{ color: ink, flexShrink: 0 }} />
              </button>
            ))}
          </div>
        </main>
      );
    }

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
              <button type="button" onClick={backToAccess} className="auth-login-mobile-back">
                <CaretLeftIcon weight="bold" aria-hidden />
                <span>Change account type</span>
              </button>
            </header>
            <div className="auth-login-back">
              <button type="button" onClick={backToAccess} className={buttonVariants({
                size: "xs", variant: "ghost", className: "",
              })}>
                <CaretLeftIcon weight="bold" />
                <span>Choose another account type</span>
              </button>
            </div>
            <div className="auth-login-heading">
              <p className="auth-login-kicker">
                {selectedPortal === "partner" ? "CORPORATE PARTNER ACCESS" : selectedPortal === "vendor" ? "SUPPLIER VENDOR ACCESS" : "CUSTOMER ACCESS"}
              </p>
              <h1>{selectedPortal === "partner" ? "Partner sign in" : selectedPortal === "vendor" ? "Supplier sign in" : "Welcome back"}</h1>
              <p>{selectedPortal === "partner"
                ? "View your workplace locations, sales and reports."
                : selectedPortal === "vendor"
                  ? "Manage the bills and payment updates for your supplies."
                  : "Sign in to order from your food court."}</p>
            </div>
            {(loginError || noToken) && (
              <div className="auth-login-error" role="alert" aria-live="polite">
                {noToken
                  ? "Sign in could not be completed because the server did not return a session."
                  : loginError || "Unable to sign in. Check your details and try again."}
                {portalMismatch && <div><button type="button" className="auth-inline-retry" onClick={backToAccess}>Choose another sign-in option</button></div>}
              </div>
            )}
            {linkWarning && <div role="alert" className="auth-login-error">Your account could not be linked. Try signing in again or use your password. <button type="button" onClick={() => {setLinkWarning(null); cancelGoogleLink();}} className="auth-inline-retry">Return to sign-in</button></div>}
            {googleLink && <div className="auth-google-link-notice" role="status">Verify your WhatsApp number to connect your {googleLink.provider ?? "Google"} account. New customer? Create an account below.</div>}
            {selectedPortal === "customer" && !googleLink && <>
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
                        setLoginError(null); setPortalMismatch(false);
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
                      onChange={(e) => {setPassword(e.target.value);setLoginError(null);setPortalMismatch(false);}}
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
              {selectedPortal === "customer" ? (
                <p className="auth-login-join">
                  New to Bro & Bro?{" "}
                  <Link to="/register" state={from ? { from } : undefined} className="auth-login-join-link">
                    Create an account
                  </Link>
                </p>
              ) : (
                <p className="auth-login-join">Business accounts are created by your Bro & Bro administrator.</p>
              )}
            </form>
          </div>
        </main>
        <OTPVerifyDialog open={otpOpen} onOpenChange={setOtpOpen} phone={identifier} contactLabel="WhatsApp number" onVerified={completeLogin} verifyOtp={(args) => verifyLoginOTP({ ...args, googleLinkTicket: googleLink?.ticket })} onResend={() => requestLoginOTP(identifier, googleLink?.ticket)} />
      </div>
    );
  },
});
