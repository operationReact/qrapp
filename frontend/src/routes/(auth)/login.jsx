import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { setUserAuth } from "@/services";
import { loginUser, requestLoginOTP, verifyLoginOTP } from "@/services/auth-service";
import OTPVerifyDialog from "@/components/OTPVerifyDialog";
import BroBites from "@/components/home/BroBites";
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
import { WhatsappLogoIcon } from "@phosphor-icons/react";
import { ArrowRight, ArrowLeft, Building2, Truck, UtensilsCrossed, ArrowUpRight } from "lucide-react";
import { PasswordInput } from "@/components/ui/password-input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { RegistrationPurposeControl } from "@/components/registration-purpose-control";
import { useAuth } from "@/context/AuthContext";
import { describeLoginError, allowsPortal } from "@/lib/portalLoginErrors";
import { canAccessAdmin, workspaceHome } from "@/lib/roles";
import { getSafeRedirect } from "@/lib/safeRedirect";

export const Route = createFileRoute("/(auth)/login")({
  component: function UserLogin() {
    const { setUser } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const from = getSafeRedirect(location.state?.from);

    const [identifier, setIdentifier] = useState(() => location.state?.socialLinkPhone || "");
    const [password, setPassword] = useState("");
    const [foodMotionPaused, setFoodMotionPaused] = useState(false);
    const [selectedPortal, setSelectedPortal] = useState(() =>
      getPendingGoogleLink() || location.state?.socialLinkPhone ? "customer" : null,
    );
    
    const [otpOpen, setOtpOpen] = useState(false);
    const [googleLink, setGoogleLink] = useState(() => getPendingGoogleLink());
    const existingAccountLinkPhone = location.state?.socialLinkPhone;
    useEffect(() => {
      if (!googleLink || existingAccountLinkPhone) return;
      navigate({ to: from === "/cart" ? "/register" : "/", replace: true,
        state: from === "/cart" ? { from: "/cart" } : undefined });
    }, [googleLink, existingAccountLinkPhone, navigate, from]);
    const [linkWarning, setLinkWarning] = useState(null);
    const [googleAvailable, setGoogleAvailable] = useState(false);
    const [appleAvailable, setAppleAvailable] = useState(false);
    const [phoneError, setPhoneError] = useState(null);

    const loginHeading = useRef(null);
    useEffect(() => {
      if (selectedPortal) loginHeading.current?.focus();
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
        const home = workspaceHome(data.user);
        if (data.mustChangePassword || data.user?.mustChangePassword) {
          window.location.assign("/change-password");
        } else if (home !== "/") {
          window.location.assign(home);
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
        // Browse and build a cart without issuing a full customer session.
        rememberGoogleLink({ ticket: result.ticket, name: result.name, provider });
        setLoginError(null);
        navigate({ to: from === "/cart" ? "/register" : "/", replace: true,
          state: from === "/cart" ? { from: "/cart" } : undefined });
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
      const businessOptions = [
        { portal: "partner", title: "Partner Login", description: "Sales & reports", Icon: Building2 },
        { portal: "vendor", title: "Vendor Login", description: "Invoices and payments", Icon: Truck },
      ];
      return (
        <main className="bb-access-page bb-access-premium bb-access-discovery">
          <div className="bb-access-shell">
            <header className="bb-access-brand">
              <img src="/bro-logo.png" alt="" width="58" height="52" />
              <span className="bb-access-brand-divider" aria-hidden="true" />
              <span><strong>Bro &amp; Bro</strong><small>Food court</small></span>
            </header>
            <section className="bb-access-actions" aria-label="Choose account type">
              <h1 className="sr-only">Choose account type</h1>
              <div className="bb-immersive-hero" data-motion-paused={foodMotionPaused}>
                <div className="bb-immersive-layers" aria-hidden="true">
                  <div className="bb-immersive-backdrop" />
                  <div className="bb-immersive-glow" />
                  <img className="bb-immersive-composition" src="/premium-artwork/hero-v3.webp" width="941" height="398" alt="" decoding="async" fetchPriority="high" onLoad={e=>{e.currentTarget.dataset.ready="true";}} onError={e=>{const image=e.currentTarget;image.dataset.ready="false";if(!image.dataset.fallback){image.dataset.fallback="true";image.src="/premium-artwork/hero.webp";}}} />
                  <div className="bb-immersive-bowl"><img src="/customer-login-food-live-v2.webp" alt="" width="320" height="320" fetchPriority="high" /></div>
                  <svg className="bb-immersive-steam" viewBox="0 0 180 120" fill="none" aria-hidden="true" focusable="false">
                    <defs>
                      <linearGradient id="bb-food-steam-tone" x1="0" y1="1" x2="0" y2="0" gradientUnits="objectBoundingBox">
                        <stop offset="0" stopColor="#fff9ef" stopOpacity=".15" />
                        <stop offset=".23" stopColor="#fffdf7" stopOpacity=".96" />
                        <stop offset=".55" stopColor="#ffffff" stopOpacity=".93" />
                        <stop offset=".84" stopColor="#fffdf7" stopOpacity=".48" />
                        <stop offset="1" stopColor="#fffdf7" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path d="M58 120 C36 102 73 88 60 67 C41 44 77 31 61 3" />
                    <path d="M94 120 C117 98 78 84 95 61 C121 37 85 21 103 0" />
                    <path d="M127 120 C149 104 114 90 130 71 C149 48 118 30 140 7" />
                  </svg>
                  <span className="bb-immersive-garnish bb-immersive-mint" />
                </div>
              </div>
              <button type="button" onClick={() => choosePortal("customer")} className="bb-access-customer">
                <span className="bb-welcome-customer-icon"><UtensilsCrossed size={24} strokeWidth={1.8} aria-hidden="true" className="bb-access-primary-icon"/></span>
                <span className="bb-access-customer-copy"><strong>Order Food</strong><small>Explore menus and order your favourites</small></span>
                <span className="bb-access-arrow"><ArrowRight size={21} aria-hidden="true"/></span>
              </button>
              <h2 className="bb-access-section-title">Business access</h2>
              <div className="bb-access-business">
                {businessOptions.map(({ portal, title, description, Icon }) => (
                  <button key={portal} type="button" onClick={() => choosePortal(portal)} className="bb-access-business-row">
                    <span className="bb-welcome-business-icon"><Icon size={19} strokeWidth={1.7} aria-hidden="true" className="bb-access-business-inline-icon"/></span>
                    <span className="bb-access-business-copy"><strong>{title}</strong><small>{description}</small></span><ArrowUpRight size={15} aria-hidden="true" className="bb-access-business-arrow"/>
                  </button>
                ))}
              </div>
            </section>
            <BroBites variant="login" foodMotionPaused={foodMotionPaused} onFoodMotionChange={setFoodMotionPaused} />
          </div>
        </main>
      );
    }

    return (
      <div className={`auth-login-page bb-role-login${selectedPortal === "customer" ? " bb-premium-customer" : ""}`}>
        <main className="auth-login-main">
          <div className="auth-login-card">
            <header className="auth-login-mobile-header">
              <img src="/bro-logo.png" alt="Bro & Bro" className="auth-login-logo" />
              <button type="button" onClick={backToAccess} className="auth-login-mobile-back" aria-label="Change account type" title="Change account type">
                <ArrowLeft size={23} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </header>
            <div className="auth-login-heading">
              {selectedPortal === "customer" ? <div className="bb-premium-food bb-live-food" data-motion-paused={foodMotionPaused}>
                <div className="bb-live-scene" aria-hidden="true">
                  <div className="bb-live-glow" />
                  <div className="bb-live-steam"><span/><span/><span/></div>
                  <div className="bb-live-bowl-window">
                    <img src="/customer-login-food-live-v2.webp" alt="" width="320" height="320" fetchPriority="high" className="bb-premium-bowl" />
                  </div>
                  {["mint", "onion", "anise", "tomato"].map(item => <span key={item} className={"bb-live-garnish bb-live-" + item} />)}
                </div>
              </div> : <span className="bb-role-symbol" aria-hidden="true">
                {selectedPortal === "partner" ? <Building2 size={28} strokeWidth={1.8} /> : selectedPortal === "vendor" ? <Truck size={28} strokeWidth={1.8} /> : <UtensilsCrossed size={28} strokeWidth={1.8} />}
              </span>}
              <p className="auth-login-kicker">
                {selectedPortal === "partner" ? "CORPORATE PARTNER" : selectedPortal === "vendor" ? "SUPPLIER VENDOR" : "Customer Login"}
              </p>
              <h1 ref={loginHeading} tabIndex={-1}>{selectedPortal === "partner" ? "Partner login" : selectedPortal === "vendor" ? "Vendor login" : "Welcome back"}</h1>
              <p>{selectedPortal === "partner" ? "Manage your workplace." : selectedPortal === "vendor" ? "Manage invoices and payments." : "Your favourite meals await."}</p>
              <span className="bb-role-accent" aria-hidden="true" />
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
            {googleLink && <button type="button" className="auth-inline-retry" onClick={cancelGoogleLink}>Back to password sign-in</button>}
            <form onSubmit={submit} className="auth-login-form">
              <section className={`auth-whatsapp-signin${googleLink ? " auth-whatsapp-signin--verify" : ""}`} aria-labelledby="auth-whatsapp-signin-title">
                <h2 id="auth-whatsapp-signin-title" className="sr-only">{googleLink ? "Verify your WhatsApp number" : "Sign in with WhatsApp"}</h2>
              <Field className="gap-2">
                <FieldLabel htmlFor="identifier">WhatsApp number</FieldLabel>
                <FieldContent>
                  <InputGroup className="auth-login-phone-field h-[52px] rounded-[14px] border-[#E6E0DB] bg-[#FFFCF9] shadow-none transition-[border-color,box-shadow]">
                    <InputGroupInput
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
                      <WhatsappLogoIcon size={21} weight="fill" className="bb-role-whatsapp" aria-hidden="true" />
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
                    className="bb-role-password-control"
                  >
                    <PasswordInput
                      value={password}
                      onChange={(e) => {setPassword(e.target.value);setLoginError(null);setPortalMismatch(false);}}
                      className="h-[52px] rounded-[14px] border-[#E6E0DB] bg-[#FFFCF9] shadow-none transition-[border-color,box-shadow] [&>input]:h-full [&>input]:rounded-none [&>input]:border-0 [&>input]:bg-transparent [&>input]:py-0 [&>input]:text-[15px] [&>input]:font-medium [&>input]:text-[#77716D] [&>input]:shadow-none [&>input]:outline-none [&>input]:placeholder:text-[#77716D] [&>input]:placeholder:font-medium [&>input]:focus-visible:border-0 [&>input]:focus-visible:ring-0 [&>button]:mr-1 [&>button]:size-9"
                      required
                      name="password"
                      id="password"
                      placeholder="Enter password"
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
            </form>
            {selectedPortal === "customer" && !googleLink && <>
              {(googleAvailable || appleAvailable) && (
                <p className="auth-login-separator auth-social-divider"><span>or continue with</span></p>
              )}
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
            </>}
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
              {selectedPortal === "customer" && <details className="bb-motion-settings bb-signin-motion">
                <summary>Motion settings</summary>
                <div className="bb-motion-options">
                  <label><input type="checkbox" checked={!foodMotionPaused} onChange={e=>setFoodMotionPaused(!e.target.checked)} /> Food animations</label>
                  <small>Device reduced-motion preferences take priority.</small>
                </div>
              </details>}
          </div>
        </main>
        <OTPVerifyDialog open={otpOpen} onOpenChange={setOtpOpen} phone={identifier} contactLabel="WhatsApp number" onVerified={completeLogin} verifyOtp={(args) => verifyLoginOTP({ ...args, googleLinkTicket: googleLink?.ticket })} onResend={() => requestLoginOTP(identifier, googleLink?.ticket)} />
      </div>
    );
  },
});
