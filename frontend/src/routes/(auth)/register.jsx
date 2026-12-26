import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";

import { requestRegistrationOTP, verifyRegistrationOTP } from "@/services/auth-service";
import { apiClient, setUserAuth } from "@/services";
import { Link } from "@tanstack/react-router";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldContent, FieldLabel } from "@/components/ui/field";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { CaretLeftIcon, WhatsappLogoIcon } from "@phosphor-icons/react";
import OTPVerifyDialog from "@/components/OTPVerifyDialog";
import { PasswordInput } from "@/components/ui/password-input";
import { PhoneInput } from "@/components/ui/phone-input";
import { ChoiceField } from "@/components/ChoiceField";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useFoodCourt } from "@/context/LocationContext";
import { extractApiError } from "@/lib/apiError";
import { getSafeRedirect } from "@/lib/safeRedirect";
import { isCustomerCheckout } from "@/lib/preOrderFlow";
import { SPECIAL_DAY_TYPES } from "@/content/specialDayOptions";
import { RegistrationPurposeControl } from "@/components/registration-purpose-control";
import { getPendingGoogleLink, clearPendingGoogleLink, getSocialRegistrationPhone } from "@/lib/pendingGoogleLink";
import "@/styles/google-workplace-onboarding.css";
import { FieldNote, FormNotice } from "@/components/ui/form-notice";
import { normalizeIndianMobileInput, validateLocationCompanySelection, findCustomerDetailsError } from "@/lib/authRegistrationFlow";

export const Route = createFileRoute("/(auth)/register")({
  component: function Register() {
    const navigate = useNavigate();
    const router = useRouter();
    const { setUser } = useAuth();
    const { activeLocationId, setActiveLocation } = useFoodCourt();
    const search = useSearch({ strict: false });
    const location = useLocation();
    const from = getSafeRedirect(location.state?.from);

    const [registrationStep, setRegistrationStep] = useState("location");
    const headingRef = useRef(null);
    const [missing, setMissing] = useState(null);
    const [showCelebrations, setShowCelebrations] = useState(false);
    const incomingPhone = location.state?.socialRegistrationPhone || getSocialRegistrationPhone();
    const [phone, setPhone] = useState(() => normalizeIndianMobileInput(incomingPhone || ""));
    useEffect(() => { if (incomingPhone) setPhone(normalizeIndianMobileInput(incomingPhone)); }, [incomingPhone]);
    const [googleLink] = useState(() => getPendingGoogleLink());
    const [linkWarning, setLinkWarning] = useState(null);
    const [name, setName] = useState(() => googleLink?.name || "");
    const [dateOfBirth, setDateOfBirth] = useState("");
    const [specialDate, setSpecialDate] = useState("");
    const [specialDayType, setSpecialDayType] = useState("");
    const [specialDayCustomLabel, setSpecialDayCustomLabel] = useState("");
    const [password, setPassword] = useState("");
    const [defaultLocationId, setDefaultLocationId] = useState(() =>
      search?.location ? String(search.location) : String(activeLocationId ?? ""),
    );
    const [customerCompanyId, setCustomerCompanyId] = useState("");
    useEffect(() => {
      if (googleLink && isCustomerCheckout(from) && activeLocationId && String(activeLocationId) !== defaultLocationId) {
        setDefaultLocationId(String(activeLocationId));
        setCustomerCompanyId("");
      }
    }, [googleLink, from, activeLocationId, defaultLocationId]);
    const [termsAccepted, setTermsAccepted] = useState(false);
    const [error, setError] = useState(null);
    const [errorTitle, setErrorTitle] = useState("Check your details");
    // What's wrong with one field. It shows under that field and goes away as soon as it is changed.
    const [bad, setBad] = useState(null);
    const fix = (field) => setBad((current) => current?.field === field ? null : current);
    const marks = (field) => bad?.field === field ? { "aria-invalid": true, "aria-describedby": `registration-${field}-error` } : {};
    const note = (field) => bad?.field === field && <FieldNote id={`registration-${field}-error`}>{bad.message}</FieldNote>;
    const [phoneTaken, setPhoneTaken] = useState(false);
    const locationsQuery = useQuery({
      queryKey: ["locations", "registration-selectable"],
      queryFn: async () => {
        const response = await apiClient.get("/api/locations/public");
        const body = response.data;
        const locations = Array.isArray(body)
          ? body
          : (body?.content || body?.data || body?.locations || []);
        return locations.filter((location) => location.active !== false && location.isActive !== false);
      },
      retry: 1,
    });
    const companiesQuery = useQuery({
      queryKey: ["customer-companies", "registration", defaultLocationId],
      enabled: Boolean(defaultLocationId),
      queryFn: async () => (await apiClient.get(`/api/locations/${defaultLocationId}/customer-companies`)).data,
      retry: 1,
    });

    const otpMutation = useMutation({
      mutationFn: () => requestRegistrationOTP({
        name: name.trim(),
        dateOfBirth,
        specialDate,
        specialDayType,
        specialDayCustomLabel,
        phone,
        password,
        googleLinkTicket: googleLink?.ticket,
        ...(defaultLocationId ? { defaultLocationId } : {}),
        customerCompanyId: Number(customerCompanyId),
        termsAccepted,
      }),
      onSuccess: () => {
        navigate({ to: "/register", search: { verify: true }, state: from ? { from } : undefined });
      },
      onError: (err) => {
        const code = err?.response?.data?.message ?? err?.response?.data;
        const messages = {
          invalid_phone_number: "Enter a valid WhatsApp number.",
          phone_taken: googleLink ? "This number already has an account. Verify it to link your social sign-in." : "This WhatsApp number already has an account. Sign in, or use another number.",
          google_link_expired: "Your sign-in has expired. Sign in again to continue. Your cart is saved.",
          apple_link_expired: "Your sign-in has expired. Sign in again to continue. Your cart is saved.",
          too_many_requests: "Too many verification attempts. Please try again later.",
          resend_cooldown: "Please wait before requesting another code.",
          customer_company_required: "Choose your company.",
          "OTP delivery unavailable": "WhatsApp verification is temporarily unavailable. Your cart is saved. Try again."
        };
        const message = messages[code] || extractApiError(err, "Unable to send verification code. Please try again.");
        setPhoneTaken(code === "phone_taken");
        setErrorTitle(code === "phone_taken" ? "You already have an account" : /_link_expired$/.test(code) ? "Please sign in again" : /too_many|cooldown/.test(code) ? "Please wait a little" : code === "invalid_phone_number" || code === "customer_company_required" ? "Check your details" : "Couldn’t send your code");
        setError(message);
      },
    });

    const handleOTPVerified = (data) => {
      if (data?.googleLinkFailed) {
        clearPendingGoogleLink();
        setLinkWarning({ ...data, googleLinkFailed: false });
        navigate({ to: "/register", search: {}, replace: true });
        return;
      }
      clearPendingGoogleLink();
      const token = data?.token;
      if (!token) {
        setErrorTitle("Your account is ready"); setError("We couldn’t sign you in by ourselves. Please sign in with your number and password.");
        return;
      }
      setUser({ ...(data.user || { phone, name }), token });
      setUserAuth(token);
      // Preserve the location selected before registration for the first order.
      const selected = locationsQuery.data?.find((item) => String(item.id) === String(defaultLocationId));
      if (selected) {
        localStorage.setItem("active-location", JSON.stringify({ ...selected, selectedByUser: true }));
        setActiveLocation(selected);
      }
      if (from) window.location.replace(from);
      else navigate({ to: "/", replace: true });
    };

    const handleContinue = () => {
      setError(null);
      const validationError = validateLocationCompanySelection({
        locationId: defaultLocationId,
        companyId: customerCompanyId,
        locations: locationsQuery.data,
        companies: companiesQuery.data,
      });
      if (validationError) {
        // Say what's missing next to it, and go there.
        const field = selectedLocation ? "company" : "location";
        const target = document.getElementById(`registration-${field}`);
        if (!target) { setError(validationError); return; }
        setMissing({ field, message: field === "location" ? "Choose your food court." : "Choose your company." });
        target.focus();
        return;
      }
      setMissing(null);
      setRegistrationStep("details");
      requestAnimationFrame(() => headingRef.current?.focus());
    };

    const handleGenerateOTP = (e) => {
      e.preventDefault();
      setError(null);
      setPhoneTaken(false);
      setErrorTitle("Check your details");
      const selectionError = validateLocationCompanySelection({ locationId: defaultLocationId, companyId: customerCompanyId, locations: locationsQuery.data, companies: companiesQuery.data });
      const detailsError = findCustomerDetailsError({ name, phone, password, specialDate, specialDayType, specialDayCustomLabel, passwordOptional: !!googleLink });
      const wrong = selectionError ? null : detailsError || (termsAccepted ? null : { field: "terms", message: "Tick this box to agree and continue." });
      setBad(googleLink ? null : wrong);
      if (selectionError) { setError(selectionError); return; }
      if (wrong) {
        if (googleLink) { setError(wrong.message); return; }
        if (/^(special|occasion)/.test(wrong.field)) setShowCelebrations(true);
        requestAnimationFrame(() => document.getElementById(wrong.field === "terms" ? "terms-accepted" : `registration-${wrong.field}`)?.focus());
        return;
      }
      otpMutation.mutate();
    };

    const handleResendOTP = () => otpMutation.mutateAsync();
    const selectedLocation = locationsQuery.data?.find(
      (location) => String(location.id) === String(defaultLocationId),
    );
    const selectedLocationName = selectedLocation
      ? selectedLocation.name || selectedLocation.title || `Location ${selectedLocation.id}`
      : "";
    const selectedCompanyName = companiesQuery.data?.find(
      (company) => String(company.id) === customerCompanyId,
    )?.name || "";

    // Defer mandatory social profile setup until checkout.
    if (googleLink && !isCustomerCheckout(from)) return <Navigate to="/" replace />;
    if (googleLink) return (
      <main className="mx-auto w-full max-w-lg min-w-0 px-4 py-5 sm:py-10">
        <a href={isCustomerCheckout(from) ? from : "/"} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-[#c51e30]"><CaretLeftIcon/> Back {isCustomerCheckout(from) ? "to checkout" : "to menu"}</a>
        <section className="space-y-4 rounded-2xl border border-[#e6dfda] bg-card p-4 sm:p-6">
          <div className="flex items-center gap-3"><img src="/bro-logo.png" alt="Bro & Bro" className="h-9 w-10 object-contain"/><div><h1 className="text-xl font-bold">Complete your profile</h1><p className="text-sm text-muted-foreground">One-time setup for your first order.</p></div></div>
          {!linkWarning && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{googleLink.provider || "Google"} account confirmed</p>}
          <p className="text-sm">Already registered? <Link to="/login" state={{...(from ? {from} : {}), verifySocial:true, socialLinkPhone:phone}} className="font-semibold text-[#c51e30] underline">Sign in instead</Link></p>
          <form noValidate onSubmit={handleGenerateOTP} className="space-y-4">
            <div className="space-y-1.5"><label htmlFor="social-location" className="text-sm font-semibold">Default food court</label>
            <select id="social-location" value={defaultLocationId} onChange={e=>{setDefaultLocationId(e.target.value);setCustomerCompanyId("");setError(null);}} required className="h-11 w-full rounded-lg border bg-background px-3 text-sm" disabled={locationsQuery.isLoading || (isCustomerCheckout(from) && !!activeLocationId)}>
              <option value="">Choose a food court</option>{(locationsQuery.data || []).map(l=><option key={l.id} value={String(l.id)}>{l.name || l.title}</option>)}
            </select>
            {locationsQuery.isError && <button type="button" onClick={()=>locationsQuery.refetch()} className="text-sm text-[#c51e30] underline">Locations unavailable. Retry</button>}</div>
            <div className="space-y-1.5"><label htmlFor="social-company" className="text-sm font-semibold">Company</label>
            <select id="social-company" value={customerCompanyId} onChange={e=>{setCustomerCompanyId(e.target.value);setError(null);}} required disabled={!defaultLocationId || companiesQuery.isLoading || companiesQuery.isError} className="h-11 w-full rounded-lg border bg-background px-3 text-sm">
              <option value="">{companiesQuery.isLoading ? "Loading companies…" : "Choose your company"}</option>{(companiesQuery.data || []).map(c=><option key={c.id} value={String(c.id)}>{c.name}</option>)}
            </select>
            {companiesQuery.isError && <button type="button" onClick={()=>companiesQuery.refetch()} className="text-sm text-[#c51e30] underline">Companies unavailable. Retry</button>}
            {companiesQuery.isSuccess && !companiesQuery.data.length && <p className="text-sm text-muted-foreground">No companies are configured for this food court. Contact the food court team.</p>}</div>
            <div className="space-y-1.5"><label htmlFor="social-name" className="text-sm font-semibold">Full name</label><Input id="social-name" value={name} onChange={e=>setName(e.target.value)} autoComplete="name" maxLength={120} required className="h-11"/></div>
            <div className="space-y-1.5"><label htmlFor="social-mobile" className="text-sm font-semibold">WhatsApp number</label><PhoneInput icon={WhatsappLogoIcon} id="social-mobile" value={phone} onChange={e=>{setPhone(normalizeIndianMobileInput(e.target.value));setError(null);setPhoneTaken(false);}} type="tel" inputMode="numeric" autoComplete="tel-national" required placeholder="10-digit number" className="h-11"/><p className="text-xs text-muted-foreground">We'll send a one-time verification code.</p></div>
            <div className="flex items-start gap-2"><input type="checkbox" id="social-terms" aria-label="Accept Terms & Conditions and Privacy Policy" checked={termsAccepted} onChange={e=>{setTermsAccepted(e.target.checked);setError(null);}} className="mt-0.5 size-5 shrink-0 cursor-pointer accent-[#e51d31]"/><label htmlFor="social-terms" className="text-sm">I agree to the <a href="/terms-and-conditions" target="_blank" rel="noreferrer" className="underline">Terms &amp; Conditions</a> and <a href="/privacy-policy" target="_blank" rel="noreferrer" className="underline">Privacy Policy</a>.</label></div>
            {linkWarning ? <FormNotice title="Couldn’t link your account" action={<button type="button" onClick={()=>handleOTPVerified(linkWarning)}>Continue with mobile</button>}>Your mobile is verified, but your social account didn’t link.</FormNotice>
              : error && <FormNotice title={errorTitle} action={phoneTaken ? <Link to="/login" state={{ from: from || "/cart", socialLinkPhone: phone }}>Verify existing account</Link> : /expired/i.test(error) ? <Link to="/login" state={{from: from || "/cart"}} onClick={clearPendingGoogleLink}>Sign in again</Link> : undefined}>{error}</FormNotice>}
            <Button type="submit" disabled={otpMutation.isPending || !!linkWarning} size="lg" className="min-h-12 w-full rounded-lg font-semibold" style={{backgroundColor:"#e51d31",color:"#fff"}}>{otpMutation.isPending ? "Sending code…" : "Verify & continue"}</Button>
            <p className="text-center text-xs text-muted-foreground">Your cart stays saved. No password required.</p>
          </form>
        </section>
        <OTPVerifyDialog open={"verify" in search && !!phone} onOpenChange={next=>{if(!next)navigate({to:"/register",search:{},state:from?{from}:undefined});}} phone={phone} contactLabel="WhatsApp number" onVerified={handleOTPVerified} verifyOtp={args=>verifyRegistrationOTP({...args,googleLinkTicket:googleLink.ticket})} onResend={handleResendOTP}/>
      </main>
    );

    return (
      <div className={`auth-register-page flex w-full min-w-0 flex-1 items-center justify-center overflow-x-hidden py-6 sm:px-4 ${googleLink ? "google-workplace-page google-workplace-page--signup" : ""}`}>
        {googleLink && registrationStep === "location" && (
          <aside className="google-workplace-aside" aria-label="Google account onboarding">
            <span className="google-workplace-aside-kicker">YOUR WORKPLACE, READY TO ORDER</span>
            <h2>Almost ready to order.</h2>
            <p>Choose your workplace, then verify your WhatsApp number once. We’ll create your Bro & Bro account and take you straight to the menu.</p>
            <div className="google-workplace-aside-steps">
              <span><i>1</i> Choose your food court</span>
              <span><i>2</i> Select your company</span>
              <span><i>3</i> Verify your number once</span>
            </div>
          </aside>
        )}
        <div className={`w-full min-w-0 ${googleLink ? "google-workplace-layout google-workplace-card-wrap" : "max-w-md"}`}>
          
          <div className="auth-register-topbar">
            <img src="/bro-logo.png" alt="Bro & Bro" className="auth-register-logo" />
            {!googleLink && (
              <Link className={buttonVariants({ size: "sm", variant: "ghost" })} to="/login" title="Back" onClick={(event) => {
                if (registrationStep !== "location") { event.preventDefault(); setRegistrationStep("location"); }
                else if (router.history.canGoBack()) { event.preventDefault(); router.history.back(); }
              }}>
                <CaretLeftIcon weight="bold" />
                <span>Back</span>
              </Link>
            )}
          </div>
          <div className="auth-register-panel">
            <div className="auth-register-heading">
              <h1 ref={headingRef} tabIndex={-1}>{registrationStep === "location" ? (googleLink ? "Choose your workplace" : "Find your food court") : "Create your account"}</h1>
              <p>{registrationStep === "location"
                ? (googleLink ? "Choose your food court and company. Then verify your WhatsApp number once." : "This sets your menu and offers. You can change it later in your profile.")
                : googleLink ? "Add your WhatsApp number and verify it once to finish creating your account." : "Almost there! Verify your mobile number to get started."}</p>
              <ol className="auth-register-steps" aria-label="Sign-up steps">
                {[["location", "Food court & company"], ["details", "Your details"]].map(([key, label], index) => (
                  <li key={key} className={registrationStep === "details" || key === "location" ? "is-reached" : ""} aria-current={registrationStep === key ? "step" : undefined}>{index + 1}. {label}</li>
                ))}
              </ol>
            </div>
            {error && registrationStep === "location" && <div className="mb-3"><FormNotice title={errorTitle}>{error}</FormNotice></div>}
            {googleLink && !linkWarning && <p role="status" className="auth-google-link-notice">Google account confirmed.</p>}
            {registrationStep === "location" && (
              <div className="auth-register-location-step">
                {locationsQuery.isLoading && <div className="choice-wait" role="status" aria-label="Loading food courts"><i /><i /></div>}
                {locationsQuery.isError && (
                  <FormNotice title="Couldn’t load the food courts" kind={locationsQuery.error?.response ? "error" : "offline"} action={<button type="button" onClick={() => locationsQuery.refetch()}>Try again</button>}>{locationsQuery.error?.response ? "Something went wrong on our side." : "Check your internet connection."}</FormNotice>
                )}
                {locationsQuery.isSuccess && !locationsQuery.data.length && <p className="choice-hint">No food courts are open for sign-up right now.</p>}
                {locationsQuery.isSuccess && locationsQuery.data.length > 0 && (
                  <ChoiceField id="registration-location" label="Your food court" placeholder="Choose your food court" searchLabel="Search food courts"
                    options={locationsQuery.data.map((item) => ({ id: String(item.id), name: item.name || item.title || `Location ${item.id}` }))}
                    value={defaultLocationId} error={missing?.field === "location" ? missing.message : undefined}
                    onChange={(id) => { if (id === defaultLocationId) return; setDefaultLocationId(id); setCustomerCompanyId(""); setMissing(null); setError(null); }} />
                )}
                {selectedLocation && companiesQuery.isLoading && <div className="choice-wait" role="status" aria-label="Loading companies"><i /><i /></div>}
                {selectedLocation && companiesQuery.isError && (
                  <FormNotice title="Couldn’t load the companies" kind={companiesQuery.error?.response ? "error" : "offline"} action={<button type="button" onClick={() => companiesQuery.refetch()}>Try again</button>}>{companiesQuery.error?.response ? "Something went wrong on our side." : "Check your internet connection."}</FormNotice>
                )}
                {selectedLocation && companiesQuery.isSuccess && !companiesQuery.data.length && <p className="choice-hint">No companies are set up for this food court yet.</p>}
                {selectedLocation && companiesQuery.isSuccess && companiesQuery.data.length > 0 && (
                  <ChoiceField key={defaultLocationId} id="registration-company" label="Your company" placeholder="Choose your company" searchLabel="Search companies" keep="Other"
                    options={companiesQuery.data.map((company) => ({ id: String(company.id), name: company.name }))}
                    value={customerCompanyId} error={missing?.field === "company" ? missing.message : undefined}
                    hint={companiesQuery.data.some((company) => company.name === "Other") ? "Company not listed? Choose Other." : undefined}
                    onChange={(id) => { setCustomerCompanyId(id); setMissing(null); setError(null); }} />
                )}
                <Button type="button" className="auth-primary-action auth-register-continue google-workplace-continue"
                  onClick={handleContinue}
                  disabled={locationsQuery.isLoading || companiesQuery.isLoading}>
                  <span>Continue</span><span className="google-workplace-continue-arrow" aria-hidden="true">→</span>
                </Button>
                <p className="auth-register-footnote">Already have an account?{" "}
                  <Link to="/login" state={from ? { from } : undefined}>Sign in</Link>
                </p>
              </div>
            )}
            {registrationStep === "details" && (
              <div className="auth-register-details-step">
                <div className="auth-register-summary">
                  <div>
                    <small className="auth-summary-label">YOUR FOOD COURT</small>
                    <strong>{selectedLocationName}</strong>
                    <span>{selectedCompanyName}</span>
                  </div>
                  <button type="button" onClick={() => { setRegistrationStep("location"); setError(null); requestAnimationFrame(() => headingRef.current?.focus()); }}>
                    Change
                  </button>
                </div>
                <form noValidate onSubmit={handleGenerateOTP} className="auth-register-form">
              <Field>
                <FieldLabel htmlFor="registration-name">Full name <span className="text-red-600">*</span></FieldLabel>
                <FieldContent>
                  <RegistrationPurposeControl type="text" label="Name" placeholder="Your Name">
                    <Input
                      value={name}
                      onChange={(e) => { setName(e.target.value); fix("name"); }}
                      {...marks("name")}
                      placeholder="Your Name"
                      id="registration-name"
                      autoComplete="name"
                      required
                      maxLength={120}
                      className="h-10"
                    />
                  </RegistrationPurposeControl>
                  {note("name")}
                </FieldContent>
              </Field>
              <Field>
                <FieldLabel htmlFor="registration-mobile">WhatsApp number <span className="text-red-600">*</span></FieldLabel>
                <FieldContent>
                  <PhoneInput
                    icon={WhatsappLogoIcon}
                    value={phone}
                    onChange={(e) => { setPhone(normalizeIndianMobileInput(e.target.value)); fix("mobile"); if (phoneTaken) { setPhoneTaken(false); setError(null); } }}
                    {...marks("mobile")}
                    {...(phoneTaken ? { "aria-invalid": true } : {})}
                    id="registration-mobile"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    required
                    placeholder="Enter mobile number"
                    aria-label="WhatsApp Number"
                    className="h-10"
                  />
                  {note("mobile") || <p className="auth-field-hint">We will send a 6-digit code to verify your number.</p>}
                </FieldContent>
              </Field>
              <Field>
                <FieldLabel htmlFor="registration-password">Password {googleLink ? "(optional)" : <span className="text-red-600">*</span>}</FieldLabel>
                <FieldContent>
                  <RegistrationPurposeControl type="password" label="Password">
                    <PasswordInput
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); fix("password"); }}
                      {...marks("password")}
                      className="h-10"
                      id="registration-password"
                      placeholder="Create your password"
                      autoComplete="new-password"
                      required={!googleLink}
                    />
                  </RegistrationPurposeControl>
                  {note("password") || <p className="auth-field-hint">{googleLink ? "Optional when using social sign-in. Use at least 8 characters if you set one." : "Use at least 8 characters. No required symbols or numbers."}</p>}
                </FieldContent>
              </Field>
              <button type="button" className="auth-celebration-toggle"
                aria-expanded={showCelebrations} aria-controls="registration-celebration-fields" onClick={() => setShowCelebrations((open) => !open)}>
                <span><strong>Celebrate with Bro & Bro</strong><small>Birthday and special-day offers (optional)</small></span>
                <span aria-hidden="true">{showCelebrations ? "−" : "+"}</span>
              </button>
              {showCelebrations && <div id="registration-celebration-fields" className="auth-celebration-fields">
                <Field>
                <FieldLabel>Birth Date</FieldLabel>
                <p className="-mt-1 mb-2 text-xs leading-relaxed text-muted-foreground">
                  Add your birthday to receive exclusive birthday offers on that day.
                </p>
                <FieldContent>
                  <RegistrationPurposeControl type="date" label="Birth Date">
                    <Input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      max={new Date().toISOString().slice(0, 10)}
                      className="h-10"
                    />
                  </RegistrationPurposeControl>
                </FieldContent>
              </Field>
              <Field>
                <FieldLabel>❤️ Special Day <span className="text-muted-foreground">(optional)</span></FieldLabel>
                <p className="-mt-1 mb-2 text-xs leading-relaxed text-muted-foreground">
                  Add an anniversary or any day that matters to you to receive exclusive offers on that day.
                </p>
                <FieldContent>
                  <div className="grid gap-3">
                    <RegistrationPurposeControl type="date" label="Special Day">
                      <Input
                        type="date"
                        value={specialDate}
                        onChange={(e) => { setSpecialDate(e.target.value); fix("special-date"); }}
                        id="registration-special-date"
                        {...marks("special-date")}
                        aria-label="❤️ Special Day"
                        className="h-10"
                      />
                    </RegistrationPurposeControl>
                    {note("special-date")}
                    <ChoiceField error={bad?.field === "occasion" ? bad.message : undefined} id="registration-occasion" label="Occasion" placeholder="Choose an occasion" searchLabel="Search occasions" keep="Other"
                      options={SPECIAL_DAY_TYPES.map((type) => ({ id: type, name: type }))} value={specialDayType}
                      onChange={(type) => { setSpecialDayType(type); setBad(null); if (type !== "Other") setSpecialDayCustomLabel(""); }} />
                  </div>
                  {specialDayType === "Other" && (
                    <RegistrationPurposeControl type="text" label="Custom special day occasion">
                      <Input
                        value={specialDayCustomLabel}
                        onChange={(e) => { setSpecialDayCustomLabel(e.target.value); fix("occasion-label"); }}
                        id="registration-occasion-label"
                        {...marks("occasion-label")}
                        placeholder="Enter your occasion"
                        maxLength={120}
                        aria-label="Custom special day occasion"
                        className="h-10"
                      />
                      {note("occasion-label")}
                    </RegistrationPurposeControl>
                  )}
                </FieldContent>
              </Field>
              </div>}
              <div className="flex mt-1 flex-col gap-2">
                <div className="flex items-start gap-3 rounded-xl border border-muted bg-muted/20 p-3 text-sm">
                  <Checkbox
                    id="terms-accepted"
                    checked={termsAccepted}
                    onCheckedChange={(checked) => {
                      setTermsAccepted(checked === true);
                      fix("terms");
                    }}
                    aria-invalid={bad?.field === "terms" || undefined}
                    aria-describedby={bad?.field === "terms" ? "terms-accepted-description registration-terms-error" : "terms-accepted-description"}
                  />
                  <label id="terms-accepted-description" htmlFor="terms-accepted" className="leading-5">
                    I agree to the{" "}
                    <a href="/terms-and-conditions" target="_blank" rel="noreferrer" className="font-medium text-primary underline">
                      Terms &amp; Conditions
                    </a>{" "}
                    and{" "}
                    <a href="/privacy-policy" target="_blank" rel="noreferrer" className="font-medium text-primary underline">
                      Privacy Policy
                    </a>.
                  </label>
                </div>
                {note("terms")}
                {linkWarning ? <FormNotice title="Couldn’t link your account" action={<button type="button" onClick={() => handleOTPVerified(linkWarning)}>Continue with mobile</button>}>Your number is verified, but your social account didn’t link.</FormNotice>
                  : error && <FormNotice title={errorTitle} action={phoneTaken ? <Link to="/login" state={{ ...(from ? { from } : {}), ...(googleLink ? { socialLinkPhone: phone } : {}) }}>{googleLink ? `Sign in to link your ${googleLink.provider ?? "Google"} account` : "Sign in instead"}</Link> : undefined}>{error}</FormNotice>}
                <Button
                  type="submit"
                  disabled={otpMutation.isPending || !!linkWarning}
                  className="auth-primary-action h-12 text-sm! font-medium!"
                >
                  {otpMutation.isPending ? "Sending code..." : "Send verification code"}
                </Button>
                <p className="auth-register-footnote">
                  Already have an account?{" "}
                  <Link to="/login" state={from ? { from } : undefined}>Sign in</Link>
                </p>
              </div>
                </form>
              </div>
            )}
          </div>
        </div>
        <OTPVerifyDialog
          open={"verify" in search && !!phone}
          onOpenChange={(next) => {
            if (!next) navigate({ to: "/register", search: {}, replace: true });
          }}
          phone={phone}
          contactLabel="WhatsApp Number"
          onVerified={handleOTPVerified}
          verifyOtp={(args) => verifyRegistrationOTP({ ...args, googleLinkTicket: googleLink?.ticket })}
          onResend={handleResendOTP}
        />
      </div>
    );
  },
});
