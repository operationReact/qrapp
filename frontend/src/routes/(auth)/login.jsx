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
import { ArrowRight, Building2, ShieldCheck, Sparkles, Store, UtensilsCrossed } from "lucide-react";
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
    const choosePortal = (portal) => {
      setLoginError(null);
      setNoToken(false);
      setLinkWarning(null);
      setSelectedPortal(portal);
    };
    const backToAccess = () => {
      cancelGoogleLink();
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
      if (googleLink) {
        if (!/^[6-9]\d{9}$/.test(identifier)) {
          setPhoneError("Enter a valid 10-digit Indian mobile number.");
          return;
        }
        otpMutation.mutate();
      } else loginMutation.mutate({ phone: identifier, password });
    };

    if (!selectedPortal) {
      const accessCard = "group flex w-full items-center gap-4 rounded-[22px] border border-[#f2dfd3] bg-white p-4 text-left shadow-[0_12px_28px_rgba(93,51,39,.07)] transition duration-200 hover:-translate-y-0.5 hover:border-[#f3b7a2] hover:shadow-[0_16px_32px_rgba(93,51,39,.11)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#ff3651]/20";
      return (
        <main className="min-h-screen overflow-x-hidden bg-[#fff8f2] px-4 py-5 text-[#2b211e] sm:px-6 sm:py-8">
          <div className="mx-auto flex min-h-[calc(100vh-2.5rem)] w-full max-w-[590px] flex-col">
            <header style={{ marginBottom: 12 }} className="mb-5 flex items-center gap-3 px-1">
              <img src="/bro-logo.png" alt="Bro & Bro" className="h-12 w-auto object-contain" />
              <span className="h-9 w-px bg-[#ead8cc]" />
              <span className="text-[11px] font-bold uppercase leading-4 tracking-[.2em] text-[#7b493f]">Bro & Bro<br />Food Court</span>
            </header>
            <section style={{ padding: "12px 16px", marginBottom: 16, borderRadius: 16, backgroundColor: "#ffe7d6" }} className="relative mb-5 overflow-hidden rounded-[26px] bg-gradient-to-br from-[#ffe7d6] via-[#ffd9ca] to-[#ffb59f] px-5 py-5 shadow-[0_14px_32px_rgba(189,91,62,.13)] sm:px-7">
              <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 size-44 rounded-full border-[22px] border-white/25" />
              <p className="relative text-[10px] font-extrabold uppercase tracking-[.18em] text-[#914a3d]">FOOD COURT EXPERIENCE</p>
              <h1 className="relative mt-2 text-[30px] font-black leading-[1.05] tracking-[-.045em] text-[#321c1a] sm:text-[34px]">Choose your access</h1>
              <p className="relative mt-2 text-sm font-medium text-[#754d43]">Sign in to your Bro & Bro account</p>
            </section>
            <button type="button" onClick={() => choosePortal("customer")} style={{ background: "linear-gradient(135deg, #c6263d, #a91440)", color: "#fff", borderRadius: 18, minHeight: 140, padding: 16 }} className="relative mb-5 flex min-h-[185px] w-full flex-col justify-between overflow-hidden rounded-[25px] border border-white/70 bg-gradient-to-br from-[#ff7950] via-[#f43d59] to-[#cf1551] p-5 text-left text-white shadow-[0_18px_38px_rgba(213,37,72,.27)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_22px_44px_rgba(213,37,72,.34)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#cf1551]/25 sm:p-6">
              <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-8 size-36 rounded-full border-[18px] border-white/10" />
              <div className="relative flex w-full items-center justify-between">
                <span style={{ backgroundColor: "#fff4d1", color: "#8b2819", borderRadius: 999 }} className="inline-flex items-center gap-2 rounded-full bg-[#fff4d1] px-3 py-1.5 text-xs font-extrabold text-[#9e321e]"><Sparkles className="size-4" /> Most popular</span>
                <ArrowRight className="size-5 transition-transform group-hover:translate-x-1" />
              </div>
              <div className="relative mt-4 flex items-center gap-4">
                <span className="grid size-[68px] shrink-0 place-items-center rounded-[20px] bg-white/15 ring-1 ring-white/25"><UtensilsCrossed className="size-9" strokeWidth={1.8} /></span>
                <span className="min-w-0"><span className="block text-[26px] font-black tracking-[-.03em]">Customer</span><span className="mt-1 block text-sm leading-5 text-white/95">Order from your workplace food court</span></span>
              </div>
              <span className="relative mt-4 rounded-full bg-white/15 px-3 py-2 text-xs font-semibold text-white/95">Browse locations, menus and your orders</span>
            </button>
            <div className="mb-3 flex items-center gap-3 px-1">
              <span className="h-px flex-1 bg-[#efc4b2]" />
              <h2 className="text-sm font-extrabold uppercase tracking-[.12em] text-[#9a403b]">Business access</h2>
              <span className="h-px flex-1 bg-[#efc4b2]" />
            </div>
            <button type="button" onClick={() => choosePortal("partner")} style={{ borderRadius: 16, padding: 12, backgroundColor: "#fff" }} className={accessCard}>
              <span className="grid size-[54px] shrink-0 place-items-center rounded-[16px] bg-[#fff0e9] text-[#a33a2d]"><Building2 className="size-7" strokeWidth={1.8} /></span>
              <span className="min-w-0 flex-1"><span className="block text-base font-extrabold sm:text-lg">Corporate partner</span><span className="mt-1 block text-xs leading-4 text-[#72635d] sm:text-sm">Sales, reports and locations</span><span className="mt-2 inline-flex rounded-full bg-[#fff0e9] px-2.5 py-1 text-[10px] font-semibold text-[#923c32] sm:text-xs">Urban Work and workplace partners</span></span>
              <ArrowRight className="size-5 shrink-0 text-[#ec3650] transition-transform group-hover:translate-x-1" />
            </button>
            <button type="button" onClick={() => choosePortal("vendor")} style={{ borderRadius: 16, padding: 12, backgroundColor: "#fff" }} className={accessCard + " mt-3"}>
              <span className="grid size-[54px] shrink-0 place-items-center rounded-[16px] bg-[#eef7e8] text-[#356541]"><Store className="size-7" strokeWidth={1.8} /></span>
              <span className="min-w-0 flex-1"><span className="block text-base font-extrabold sm:text-lg">Supplier vendor</span><span className="mt-1 block text-xs leading-4 text-[#72635d] sm:text-sm">Bills and payment updates</span><span className="mt-2 inline-flex rounded-full bg-[#eef7e8] px-2.5 py-1 text-[10px] font-semibold text-[#356541] sm:text-xs">For food court suppliers</span></span>
              <ArrowRight className="size-5 shrink-0 text-[#ec3650] transition-transform group-hover:translate-x-1" />
            </button>
            <p className="mt-auto flex items-center justify-center gap-2 pt-5 text-center text-xs leading-5 text-[#766b66]"><ShieldCheck className="size-5 shrink-0 text-[#ee3150]" />Your access is based on the account created for you.</p>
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
