import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { setUserAuth } from "@/services";
import { loginUser, requestLoginOTP, verifyLoginOTP } from "@/services/auth-service";
import OTPVerifyDialog from "@/components/OTPVerifyDialog";
import BroBites from "@/components/home/BroBites";
import SigninFoodScene from "@/components/home/SigninFoodScene";
import GoogleCustomerSignIn from "@/components/GoogleCustomerSignIn";
import AppleCustomerSignIn from "@/components/AppleCustomerSignIn";
import { normalizeIndianMobileInput } from "@/lib/authRegistrationFlow";
import { getPendingGoogleLink, rememberGoogleLink, clearPendingGoogleLink, setSocialRegistrationPhone } from "@/lib/pendingGoogleLink";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldLabel,
} from "@/components/ui/field";
import { WhatsappLogoIcon } from "@phosphor-icons/react";
import { ArrowRight, ArrowLeft, Building2, Truck, Store, UtensilsCrossed, ArrowUpRight } from "lucide-react";
import { PasswordInput } from "@/components/ui/password-input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { RegistrationPurposeControl } from "@/components/registration-purpose-control";
import { useAuth } from "@/context/AuthContext";
import { FieldNote, FormNotice } from "@/components/ui/form-notice";
import { describeLoginError, allowsPortal, loginErrorTitle } from "@/lib/portalLoginErrors";
import { BUSINESS_ACCOUNT_MESSAGE, isCustomerOnlyApp } from "@/lib/loginOptions";
import { canAccessAdmin, workspaceHome } from "@/lib/roles";
import { getSafeRedirect } from "@/lib/safeRedirect";
import { isCustomerCheckout } from "@/lib/preOrderFlow";

export const Route = createFileRoute("/(auth)/login")({
  component: function UserLogin() {
    const { user, setUser } = useAuth();
    const [alreadySignedIn] = useState(() => Boolean(user?.token));
    const navigate = useNavigate();
    const location = useLocation();
    const from = getSafeRedirect(location.state?.from);
    const verifyAtSignIn = (from === "/cart" || from === "/pre-orders") && (location.state?.verifySocial === true || !!location.state?.socialLinkPhone);

    const customerOnly = isCustomerOnlyApp();
    const [identifier, setIdentifier] = useState(() => location.state?.socialLinkPhone || "");
    const [password, setPassword] = useState("");
    const [foodMotionPaused, setFoodMotionPaused] = useState(false);
    const [selectedPortal, setSelectedPortal] = useState(() =>
      customerOnly || getPendingGoogleLink() || isCustomerCheckout(from) ? "customer" : new URLSearchParams(window.location.search).get("portal") === "partner" ? "partner" : null,
    );
    
    const [otpOpen, setOtpOpen] = useState(false);
    const [googleLink, setGoogleLink] = useState(() => getPendingGoogleLink());
    const existingAccountLinkPhone = location.state?.socialLinkPhone;
    useEffect(() => {
      if (!googleLink || verifyAtSignIn) return;
      navigate({ to: isCustomerCheckout(from) ? "/register" : "/", replace: true,
        state: isCustomerCheckout(from) ? {from} : undefined });
    }, [googleLink, verifyAtSignIn, navigate, from]);
    // Swiping back after signing in must not show the sign-in form again.
    useEffect(() => {
      if (alreadySignedIn && !getPendingGoogleLink()) navigate({ to: from || "/", replace: true });
    }, [alreadySignedIn, from, navigate]);
    const [linkWarning, setLinkWarning] = useState(null);
    const [googleAvailable, setGoogleAvailable] = useState(false);
    const [appleAvailable, setAppleAvailable] = useState(false);
    const [phoneError, setPhoneError] = useState(null);
    const [passwordError, setPasswordError] = useState(null);
    const [loginCode, setLoginCode] = useState(null);

    const loginHeading = useRef(null);
    const loginForm = useRef(null);
    useEffect(() => {
      if (selectedPortal) loginHeading.current?.focus();
    }, [selectedPortal]);
    useEffect(() => {
      if (googleLink || location.state?.socialLinkPhone) setSelectedPortal("customer");
    }, [googleLink, location.state?.socialLinkPhone]);

    const [noToken, setNoToken] = useState(false);
    const [loginError, setLoginError] = useState(null);
    const [portalMismatch, setPortalMismatch] = useState(false);
    const wrongDetails = !!loginError && loginCode === "invalid_credentials";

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
          setLoginCode("portal_access_denied");
          setLoginError(customerOnly ? BUSINESS_ACCOUNT_MESSAGE : describeLoginError({response:{status:403,data:{code:"portal_access_denied"}}},selectedPortal).message);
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
          window.location.replace("/change-password");
        } else if (home !== "/") {
          window.location.replace(home);
        } else if (from) {
          window.location.replace(from);
        } else {
          window.location.replace("/");
        }
    };
    const loginMutation = useMutation({
      mutationFn: loginUser,
      onError: (error) => {
        const detail = describeLoginError(error, selectedPortal);
        setPortalMismatch(detail.code === "portal_access_denied");
        setLoginCode(detail.code);
        setLoginError(customerOnly && detail.code === "portal_access_denied" ? BUSINESS_ACCOUNT_MESSAGE : detail.message);
      },
      onSuccess: completeLogin,
    });
    const otpMutation = useMutation({
      mutationFn: () => requestLoginOTP(identifier, googleLink?.ticket),
      onSuccess: () => setOtpOpen(true),
      onError: () => { setLoginCode("code_not_sent"); setLoginError("Check your number, then try again in a minute."); },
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
      if (customerOnly) { navigate({ to: "/" }); return; }
      setSelectedPortal(null);
      if (existingAccountLinkPhone) navigate({ to: "/login", replace: true });
    };
    const handleSocialResult = (provider, result) => {
      if (result.status === "signed_in") completeLogin(result.session);
      else if (result.status === "mobile_verification_required") {
        // Browse and build a cart without issuing a full customer session.
        rememberGoogleLink({ ticket: result.ticket, name: result.name, provider });
        setLoginError(null);
        if (verifyAtSignIn) {
          setSelectedPortal("customer");
          setGoogleLink(getPendingGoogleLink());
          setPassword("");
        } else {
          navigate({ to: isCustomerCheckout(from) ? "/register" : "/", replace: true,
            state: isCustomerCheckout(from) ? {from} : undefined });
        }
      }
    };

    const createSocialAccount = () => {
      setOtpOpen(false);
      const number = normalizeIndianMobileInput(loginForm.current?.querySelector("input[name=identifier]")?.value || identifier);
      setSocialRegistrationPhone(number);
      navigate({to:"/register", state:{...(from ? {from} : {}), socialRegistrationPhone:number}});
    };
    const submit = (e) => {
      e.preventDefault();
      setNoToken(false);
      setLoginError(null);
      setPhoneError(null);
      setPasswordError(null);
      setPortalMismatch(false);
      if (!/^[6-9]\d{9}$/.test(identifier)) {
        setPhoneError(identifier ? "Enter all 10 digits of your mobile number." : "Enter your WhatsApp number.");
        loginForm.current?.querySelector("#identifier")?.focus();
        return;
      }
      if (!googleLink && !password) {
        setPasswordError("Enter your password.");
        loginForm.current?.querySelector("#password")?.focus();
        return;
      }
      if (googleLink) otpMutation.mutate();
      else loginMutation.mutate({ phone: identifier, password, portal: selectedPortal });
    };

    if (!selectedPortal) {
      const businessOptions = [
        { portal: "operator", title: "Operator Login", description: "Admin & food court staff", Icon: Store },
        { portal: "vendor", title: "Supplier Login", description: "Invoices & payments", Icon: Truck },
        { portal: "partner", title: "Partner Login", description: "Sales & reports", Icon: Building2 },
      ];
      return (
        <main className="bb-access-page bb-access-premium bb-access-discovery bb-entry-natural bb-entry-editorial bb-entry-signature">
          <div className="bb-access-shell">
            <header className="bb-access-brand">
              <img src="/bro-logo.png" alt="" width="58" height="52" />
              <span className="bb-access-brand-divider" aria-hidden="true" />
              <span><strong>Bro &amp; Bro</strong><small>Food court</small></span>
            </header>
            <section className="bb-access-actions" aria-label="Choose account type">
              <h1 className="sr-only">Choose account type</h1>
              <div className="bb-entry-stage" data-motion-paused={foodMotionPaused}>
                <div className="bb-entry-hero-copy">
                  <span className="bb-entry-kicker">YOUR WORKPLACE FOOD COURT</span>
                  <p className="bb-entry-hero-title">Good food.<br/><em>Better breaks.</em></p>
                  <p className="bb-entry-hero-description">Fresh meals, quick bites and everything in between.</p>
                </div>
                <div className="bb-entry-food-stage" aria-hidden="true">
                  <div className="bb-entry-food-halo"/>
                  <div className="bb-entry-platter bb-entry-depth-carousel">
                    {[
                      {src:"/premium-artwork/entry-food-composition.webp",width:660,height:502,key:"biryani"},
                      {src:"/premium-artwork/preorder-hero.webp",width:512,height:334,key:"breakfast"},
                      {src:"/premium-artwork/party-hero.webp",width:512,height:274,key:"banquet"}
                    ].map((dish,i)=><div key={dish.key} className="bb-entry-depth-card" data-dish={dish.key} style={{"--phase":(-i*4)+"s"}}>
                      {i===0&&<div className="bb-immersive-steam bb-vapour bb-entry-vapour">
                        {Array.from({length:6},(_,i)=><span className="bb-vapour-wisp" key={i}/>)}
                      </div>}
                      <img className={i===0?"bb-entry-composition bb-entry-depth-image":"bb-entry-depth-image"} src={dish.src} alt="" width={dish.width} height={dish.height} decoding="async" fetchPriority={i===0?"high":"auto"} draggable={false}/>
                    </div>)}
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => choosePortal("customer")} className="bb-access-customer">
                <span className="bb-welcome-customer-icon"><UtensilsCrossed size={24} strokeWidth={1.8} aria-hidden="true" className="bb-access-primary-icon"/></span>
                <span className="bb-access-customer-copy"><strong>Customer Login</strong><small>Sign in to your account</small></span>
                <span className="bb-access-arrow"><ArrowRight size={21} aria-hidden="true"/></span>
              </button>
              <h2 className="bb-access-section-title">Business access</h2>
              <div className="bb-access-business">
                {businessOptions.map(({ portal, title, description, Icon }) => (
                  <button key={portal} type="button" onClick={() => choosePortal(portal)} className="bb-access-business-row" data-portal={portal}>
                    <span className="bb-welcome-business-icon"><Icon size={19} strokeWidth={1.7} aria-hidden="true" className="bb-access-business-inline-icon"/></span>
                    <span className="bb-access-business-copy"><strong>{title}</strong><small>{description}</small></span>{portal === "partner" ? <ArrowRight size={16} aria-hidden="true" className="bb-access-business-arrow"/> : <ArrowUpRight size={15} aria-hidden="true" className="bb-access-business-arrow"/>}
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
              <button type="button" onClick={backToAccess} className="auth-login-mobile-back" aria-label={customerOnly ? "Back to home" : "Change account type"} title={customerOnly ? "Back to home" : "Change account type"}>
                <ArrowLeft size={23} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </header>
            <div className="auth-login-heading">
              {selectedPortal === "customer" ? <SigninFoodScene paused={foodMotionPaused} /> : <span className="bb-role-symbol" aria-hidden="true">
                {selectedPortal === "partner" ? <Building2 size={28} strokeWidth={1.8} /> : selectedPortal === "vendor" ? <Truck size={28} strokeWidth={1.8} /> : selectedPortal === "operator" ? <Store size={28} strokeWidth={1.8} /> : <UtensilsCrossed size={28} strokeWidth={1.8} />}
              </span>}
              <p className="auth-login-kicker">
                {selectedPortal === "partner" ? "CORPORATE PARTNER" : selectedPortal === "vendor" ? "SUPPLIER" : selectedPortal === "operator" ? "ADMINISTRATION & OPERATIONS" : "Customer Login"}
              </p>
              <h1 ref={loginHeading} tabIndex={-1}>{selectedPortal === "partner" ? "Partner login" : selectedPortal === "vendor" ? "Supplier login" : selectedPortal === "operator" ? "Operator login" : "Welcome back"}</h1>
              <p>{selectedPortal === "partner" ? "Manage your workplace." : selectedPortal === "vendor" ? "Manage invoices and payments." : selectedPortal === "operator" ? "Sign in to your assigned admin or food court workspace." : "Your favourite meals await."}</p>
              <span className="bb-role-accent" aria-hidden="true" />
            </div>
            {googleLink && <div className="auth-google-link-notice" role="status">{googleLink.provider ?? "Google"} account confirmed. Already registered? Verify your WhatsApp number to sign in. New customer? Create an account below.</div>}
            {googleLink && <button type="button" className="auth-inline-retry" onClick={cancelGoogleLink}>Back to password sign-in</button>}
            <form ref={loginForm} onSubmit={submit} noValidate className="auth-login-form">
              <section className={`auth-whatsapp-signin${googleLink ? " auth-whatsapp-signin--verify" : ""}`} aria-labelledby="auth-whatsapp-signin-title">
                <h2 id="auth-whatsapp-signin-title" className="sr-only">{googleLink ? "Verify your WhatsApp number" : "Sign in with WhatsApp"}</h2>
              <Field className="gap-2">
                <FieldLabel htmlFor="identifier">WhatsApp number</FieldLabel>
                <FieldContent>
                  <InputGroup className="auth-login-phone-field h-[52px] rounded-[14px] border-[#E6E0DB] bg-[#FFFCF9] shadow-none transition-[border-color,box-shadow]">
                    <InputGroupInput
                      value={identifier}
                      onInput={googleLink ? e=>setSocialRegistrationPhone(normalizeIndianMobileInput(e.currentTarget.value)) : undefined}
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
                      aria-invalid={!!phoneError || wrongDetails || undefined}
                      aria-describedby={phoneError ? "identifier-error" : undefined}
                      className="h-full rounded-none border-0 bg-transparent px-3.5 py-0 text-[15px] font-medium text-[#77716D] shadow-none outline-none placeholder:text-[#77716D] placeholder:font-medium focus-visible:border-0 focus-visible:ring-0"
                    />
                    <InputGroupAddon align="inline-start" className="pl-3.5 pr-0 text-[#302824]">
                      <WhatsappLogoIcon size={21} weight="fill" className="bb-role-whatsapp" aria-hidden="true" />
                      <span className="auth-phone-prefix">+91</span>
                    </InputGroupAddon>
                  </InputGroup>
                  <FieldNote id="identifier-error">{phoneError}</FieldNote>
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
                      onChange={(e) => {setPassword(e.target.value);setPasswordError(null);setLoginError(null);setPortalMismatch(false);}}
                      aria-invalid={!!passwordError || wrongDetails || undefined}
                      aria-describedby={passwordError ? "password-error" : undefined}
                      className="h-[52px] rounded-[14px] border-[#E6E0DB] bg-[#FFFCF9] shadow-none transition-[border-color,box-shadow] [&>input]:h-full [&>input]:rounded-none [&>input]:border-0 [&>input]:bg-transparent [&>input]:py-0 [&>input]:text-[15px] [&>input]:font-medium [&>input]:text-[#77716D] [&>input]:shadow-none [&>input]:outline-none [&>input]:placeholder:text-[#77716D] [&>input]:placeholder:font-medium [&>input]:focus-visible:border-0 [&>input]:focus-visible:ring-0 [&>button]:mr-1 [&>button]:size-9"
                      required
                      name="password"
                      id="password"
                      placeholder="Enter password"
                      autoComplete="current-password"
                      enterKeyHint="go"
                    />
                  </RegistrationPurposeControl>
                  <FieldNote id="password-error">{passwordError}</FieldNote>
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
              {googleLink && <p className="auth-field-hint">If your number is registered, you’ll receive a 6-digit WhatsApp code to connect your {googleLink.provider ?? "Google"} account.</p>}
              {linkWarning ? <FormNotice title="Couldn’t link your account" action={<button type="button" onClick={() => {setLinkWarning(null); cancelGoogleLink();}}>Return to sign-in</button>}>Try signing in again, or use your password.</FormNotice>
                : (loginError || noToken) && <FormNotice title={noToken ? "Couldn’t sign you in" : loginErrorTitle(loginCode)} kind={loginCode === "network_error" ? "offline" : "error"}
                  action={portalMismatch && !customerOnly ? <button type="button" onClick={backToAccess}>Choose another sign-in option</button> : wrongDetails ? <Link to="/forget-password">Reset my password</Link> : undefined}>
                  {noToken ? "Something went wrong on our side. Please try again." : loginError}</FormNotice>}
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
            {/* Google and Apple sign-in here need a pop-up window, which the iPhone app does not allow. */}
            {selectedPortal === "customer" && !googleLink && !customerOnly && <>
              {(googleAvailable || appleAvailable) && (
                <p className="auth-login-separator auth-social-divider"><span>or continue with</span></p>
              )}
              <div className="auth-social-buttons">
                <GoogleCustomerSignIn
                  onResult={(result) => handleSocialResult("Google", result)}
                  onError={(message) => { setLoginCode(null); setLoginError(message); }}
                  onAvailabilityChange={setGoogleAvailable}
                />
                <AppleCustomerSignIn
                  onResult={(result) => handleSocialResult("Apple", result)}
                  onError={(message) => { setLoginCode(null); setLoginError(message); }}
                  onAvailabilityChange={setAppleAvailable}
                />
              </div>
            </>}
              {selectedPortal === "customer" ? (
                <p className="auth-login-join">
                  New to Bro & Bro?{" "}
                  {googleLink ? <button type="button" className="auth-login-join-link" onClick={createSocialAccount}>Create an account</button> : <Link to="/register" state={from ? {from} : undefined} className="auth-login-join-link">Create an account</Link>}
                </p>
              ) : (
                <p className="auth-login-join">Business accounts are created by your Bro & Bro administrator.</p>
              )}

          </div>
        </main>
        <OTPVerifyDialog open={otpOpen} onOpenChange={setOtpOpen} phone={identifier} contactLabel="WhatsApp number" onVerified={completeLogin} verifyOtp={(args) => verifyLoginOTP({ ...args, googleLinkTicket: googleLink?.ticket })} onResend={() => requestLoginOTP(identifier, googleLink?.ticket)} onCreateAccount={googleLink ? createSocialAccount : undefined} />
      </div>
    );
  },
});
