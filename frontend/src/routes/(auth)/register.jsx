import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearch } from "@tanstack/react-router";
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
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useFoodCourt } from "@/context/LocationContext";
import { extractApiError } from "@/lib/apiError";
import { getSafeRedirect } from "@/lib/safeRedirect";
import { isCustomerCheckout } from "@/lib/preOrderFlow";
import { SPECIAL_DAY_TYPES } from "@/content/specialDayOptions";
import { RegistrationPurposeControl } from "@/components/registration-purpose-control";
import { getPendingGoogleLink, clearPendingGoogleLink, getSocialRegistrationPhone } from "@/lib/pendingGoogleLink";
import "@/styles/google-workplace-onboarding.css";
import { normalizeIndianMobileInput, validateLocationCompanySelection, validateCustomerDetails } from "@/lib/authRegistrationFlow";

export const Route = createFileRoute("/(auth)/register")({
  component: function Register() {
    const navigate = useNavigate();
    const { setUser } = useAuth();
    const { activeLocationId, setActiveLocation } = useFoodCourt();
    const search = useSearch({ strict: false });
    const location = useLocation();
    const from = getSafeRedirect(location.state?.from);

    const [registrationStep, setRegistrationStep] = useState("location");
    const headingRef = useRef(null);
    const [locationSearch, setLocationSearch] = useState("");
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
    const [customerCompanySearch, setCustomerCompanySearch] = useState("");
    const companyComboboxAnchor = useComboboxAnchor();
    const locationComboboxAnchor = useComboboxAnchor();
    const occasionComboboxAnchor = useComboboxAnchor();
    const [error, setError] = useState(null);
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
          phone_taken: "This number already has an account. Verify it to link your social sign-in.",
          google_link_expired: "Your sign-in has expired. Sign in again to continue. Your cart is saved.",
          apple_link_expired: "Your sign-in has expired. Sign in again to continue. Your cart is saved.",
          too_many_requests: "Too many verification attempts. Please try again later.",
          resend_cooldown: "Please wait before requesting another code.",
          customer_company_required: "Choose your company.",
          "OTP delivery unavailable": "WhatsApp verification is temporarily unavailable. Your cart is saved. Try again."
        };
        const message = messages[code] || extractApiError(err, "Unable to send verification code. Please try again.");
        setPhoneTaken(code === "phone_taken");
        setError(message);
      },
    });

    const handleOTPVerified = (data) => {
      if (data?.googleLinkFailed) {
        clearPendingGoogleLink();
        setLinkWarning({ ...data, googleLinkFailed: false });
        navigate({ to: "/register", search: {} });
        return;
      }
      clearPendingGoogleLink();
      const token = data?.token;
      if (!token) {
        setError("Registration succeeded but no token returned");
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
      if (from) window.location.assign(from);
      else navigate({ to: "/" });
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
        setError(validationError);
        return;
      }
      setRegistrationStep("details");
      requestAnimationFrame(() => headingRef.current?.focus());
    };

    const handleGenerateOTP = (e) => {
      e.preventDefault();
      setError(null);
      setPhoneTaken(false);
      if (!termsAccepted) {
        setError("Please accept the Terms & Conditions and Privacy Policy to create your account.");
        return;
      }
      const selectionError = validateLocationCompanySelection({ locationId: defaultLocationId, companyId: customerCompanyId, locations: locationsQuery.data, companies: companiesQuery.data });
      const detailsError = validateCustomerDetails({ name, phone, password, specialDate, specialDayType, specialDayCustomLabel, passwordOptional: !!googleLink });
      if (selectionError || detailsError) {
        setError(selectionError || detailsError);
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
          {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}
            {phoneTaken && <div className="mt-2"><Link to="/login" state={{ from: from || "/cart", socialLinkPhone: phone }} className="font-semibold underline">Verify existing account</Link></div>}
            {/expired/i.test(error) && <div className="mt-2"><Link to="/login" state={{from: from || "/cart"}} onClick={clearPendingGoogleLink} className="font-semibold underline">Sign in again</Link></div>}
          </div>}
          {linkWarning && <div role="alert" className="rounded-lg bg-amber-50 p-3 text-sm">Your mobile is verified, but social account linking failed. <button type="button" className="underline" onClick={()=>handleOTPVerified(linkWarning)}>Continue with mobile</button></div>}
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
              <Link className={buttonVariants({ size: "sm", variant: "ghost" })} to="/" title="Back to locations">
                <CaretLeftIcon weight="bold" />
                <span>Back</span>
              </Link>
            )}
          </div>
          <div className="auth-register-panel">
            <div className="auth-register-heading">
              <span className="auth-register-eyebrow">{googleLink && registrationStep === "location" ? "BRO & BRO FOOD COURT" : "JOIN BRO & BRO"}</span>
              <h1 ref={headingRef} tabIndex={-1}>{registrationStep === "location" ? (googleLink ? "Choose your workplace" : "Find your food court") : "Create your account"}</h1>
              <p>{registrationStep === "location"
                ? (googleLink ? "Choose your food court and company. Then verify your WhatsApp number once." : "Select your location and company for the right menu and offers.")
                : googleLink ? "Add your WhatsApp number and verify it once to finish creating your account." : "Almost there! Verify your mobile number to get started."}</p>
              <ol className="auth-register-steps" aria-label="Sign-up steps">
                {[["location", "Food court & company"], ["details", "Your details"]].map(([key, label], index) => (
                  <li key={key} className={registrationStep === "details" || key === "location" ? "is-reached" : ""} aria-current={registrationStep === key ? "step" : undefined}>{index + 1}. {label}</li>
                ))}
              </ol>
            </div>
            {error && (
              <div role="alert" className="mb-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                <span>{error}</span>
                {phoneTaken && googleLink && (
                  <Link
                    to="/login"
                    state={{ ...(from ? { from } : {}), socialLinkPhone: phone }}
                    className="mt-2 block font-semibold underline"
                  >
                    Sign in to link your {googleLink.provider ?? "Google"} account
                  </Link>
                )}
              </div>
            )}
            {linkWarning && <div role="alert" className="auth-login-error">Your account is verified but your social account could not be linked. <button type="button" className="auth-inline-retry" onClick={() => handleOTPVerified(linkWarning)}>Continue with mobile</button></div>}
            {googleLink && !linkWarning && <p role="status" className="auth-google-link-notice">Google account confirmed.</p>}
            {registrationStep === "location" && (
              <div className="auth-register-location-step">
                <Field>
              <FieldLabel>Location <span className="text-red-600">*</span></FieldLabel>
              <FieldContent>
                {locationsQuery.isLoading && (
                  <div className="min-h-12 animate-pulse rounded-xl border bg-muted" aria-label="Loading locations" />
                )}
                {locationsQuery.isError && (
                  <p className="auth-form-error" role="alert" aria-live="polite">
                    {extractApiError(locationsQuery.error, "Locations are temporarily unavailable.")}{" "}
                    <button type="button" className="auth-inline-retry" onClick={() => locationsQuery.refetch()}>Try again</button>
                  </p>
                )}
                {locationsQuery.isSuccess && !locationsQuery.data.length && (
                  <p className="rounded-xl border border-muted px-3 py-3 text-sm text-muted-foreground">
                    No locations are currently available.
                  </p>
                )}
                {locationsQuery.isSuccess && locationsQuery.data.length > 0 && (
                  <Combobox
                    items={locationsQuery.data.map((location) => location.name || location.title || `Location ${location.id}`)}
                    value={selectedLocationName || locationSearch}
                    onValueChange={(value) => {
                      setLocationSearch(value || "");
                      const selectedLocation = locationsQuery.data.find(
                        (location) => (location.name || location.title || `Location ${location.id}`) === value,
                      );
                      setDefaultLocationId(selectedLocation ? String(selectedLocation.id) : "");
                      setCustomerCompanyId("");
                      setCustomerCompanySearch("");
                      setError(null);
                    }}
                  >
                    <div ref={locationComboboxAnchor}>
                      <RegistrationPurposeControl type="location" label="Preferred Location">
                        <ComboboxInput
                          required
                          placeholder="Choose a location"
                          aria-label="Preferred Location"
                          className="min-h-12 w-full rounded-xl text-base"
                        />
                      </RegistrationPurposeControl>
                    </div>
                    <ComboboxContent className="auth-register-dropdown" anchor={locationComboboxAnchor} className="google-workplace-options">
                      <ComboboxEmpty>No matching locations.</ComboboxEmpty>
                      <ComboboxList>
                        {locationsQuery.data.map((location) => {
                          const label = location.name || location.title || `Location ${location.id}`;
                          return <ComboboxItem key={location.id} value={label} className="google-workplace-option">{label}</ComboboxItem>;
                        })}
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>
                )}
              </FieldContent>
            </Field>
            <Field>
              <FieldLabel>Company <span className="text-red-600">*</span></FieldLabel>
              <FieldContent>
                {!defaultLocationId && <><div className="google-workplace-disabled" aria-disabled="true">Choose your company <span aria-hidden="true">⌄</span></div><p className="google-workplace-hint">Choose a location first.</p></>}
                {defaultLocationId && companiesQuery.isLoading && <div className="min-h-12 animate-pulse rounded-xl border bg-muted" aria-label="Loading customer companies" />}
                {defaultLocationId && companiesQuery.isError && (
                  <p className="auth-form-error" role="alert" aria-live="polite">
                    {extractApiError(companiesQuery.error, "Companies are temporarily unavailable.")}{" "}
                    <button type="button" className="auth-inline-retry" onClick={() => companiesQuery.refetch()}>Try again</button>
                  </p>
                )}
                {defaultLocationId && companiesQuery.isSuccess && !companiesQuery.data.length && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">No companies are set up for this food court yet.</p>}
                {defaultLocationId && companiesQuery.isSuccess && companiesQuery.data.length > 0 && (
                  <Combobox
                    items={companiesQuery.data.map((company) => company.name)}
                    // "Other" stays in the list whatever is typed, so nobody gets stuck.
                    filter={(name, query) => name === "Other" || !query || query === customerCompanySearch || name.toLowerCase().includes(query.trim().toLowerCase())}
                    value={customerCompanySearch}
                    onValueChange={(value) => {
                      const selectedCompany = companiesQuery.data.find((company) => company.name === value);
                      setCustomerCompanySearch(value);
                      setCustomerCompanyId(selectedCompany ? String(selectedCompany.id) : "");
                      setError(null);
                    }}
                  >
                    <div ref={companyComboboxAnchor}>
                      <RegistrationPurposeControl type="company" label="Company">
                        <ComboboxInput
                          required
                          placeholder="Choose your company"
                          aria-label="Company"
                          className="h-10"
                        />
                      </RegistrationPurposeControl>
                    </div>
                    <ComboboxContent className="auth-register-dropdown" anchor={companyComboboxAnchor} className="google-workplace-options">
                      <ComboboxEmpty>No matching company.</ComboboxEmpty>
                      <ComboboxList>
                        {(name) => <ComboboxItem key={name} value={name} className="google-workplace-option">{name}</ComboboxItem>}
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>
                )}
                {companiesQuery.data?.some((company) => company.name === "Other") && <p className="auth-field-hint">Not in the list? Choose Other.</p>}
              </FieldContent>
            </Field>
                <Button type="button" className="auth-primary-action auth-register-continue google-workplace-continue"
                  onClick={handleContinue}
                  disabled={locationsQuery.isLoading || companiesQuery.isLoading || !defaultLocationId || !customerCompanyId}>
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
                <form onSubmit={handleGenerateOTP} className="auth-register-form">
              <Field>
                <FieldLabel htmlFor="registration-name">Full name <span className="text-red-600">*</span></FieldLabel>
                <FieldContent>
                  <RegistrationPurposeControl type="text" label="Name" placeholder="Your Name">
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your Name"
                      id="registration-name"
                      autoComplete="name"
                      required
                      maxLength={120}
                      className="h-10"
                    />
                  </RegistrationPurposeControl>
                </FieldContent>
              </Field>
              <Field>
                <FieldLabel htmlFor="registration-mobile">WhatsApp number <span className="text-red-600">*</span></FieldLabel>
                <FieldContent>
                  <PhoneInput
                    icon={WhatsappLogoIcon}
                    value={phone}
                    onChange={(e) => setPhone(normalizeIndianMobileInput(e.target.value))}
                    id="registration-mobile"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    required
                    placeholder="Enter mobile number"
                    aria-label="WhatsApp Number"
                    className="h-10"
                  />
                  <p className="auth-field-hint">We will send a 6-digit code to verify your number.</p>
                </FieldContent>
              </Field>
              <Field>
                <FieldLabel htmlFor="registration-password">Password {googleLink ? "(optional)" : <span className="text-red-600">*</span>}</FieldLabel>
                <FieldContent>
                  <RegistrationPurposeControl type="password" label="Password">
                    <PasswordInput
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-10"
                      id="registration-password"
                      placeholder="Create your password"
                      autoComplete="new-password"
                      required={!googleLink}
                    />
                  </RegistrationPurposeControl>
                  <p className="auth-field-hint">{googleLink ? "Optional when using social sign-in. Use at least 8 characters if you set one." : "Use at least 8 characters. No required symbols or numbers."}</p>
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
                  <div className="grid gap-2 sm:grid-cols-2">
                    <RegistrationPurposeControl type="date" label="Special Day">
                      <Input
                        type="date"
                        value={specialDate}
                        onChange={(e) => setSpecialDate(e.target.value)}
                        aria-label="❤️ Special Day"
                        className="h-10"
                      />
                    </RegistrationPurposeControl>
                    <Combobox
                      items={SPECIAL_DAY_TYPES}
                      value={specialDayType}
                      onValueChange={(value) => {
                        setSpecialDayType(value);
                        if (value !== "Other") setSpecialDayCustomLabel("");
                      }}
                    >
                      <div ref={occasionComboboxAnchor}>
                        <RegistrationPurposeControl type="select" label="Special Day occasion">
                          <ComboboxInput
                            placeholder="Choose an occasion"
                            aria-label="Special Day occasion"
                            className="h-10"
                          />
                        </RegistrationPurposeControl>
                      </div>
                      <ComboboxContent className="auth-register-dropdown" anchor={occasionComboboxAnchor}>
                        <ComboboxEmpty>No matching occasions.</ComboboxEmpty>
                        <ComboboxList>
                          {SPECIAL_DAY_TYPES.map((type) => (
                            <ComboboxItem key={type} value={type}>{type}</ComboboxItem>
                          ))}
                        </ComboboxList>
                      </ComboboxContent>
                    </Combobox>
                  </div>
                  {specialDayType === "Other" && (
                    <RegistrationPurposeControl type="text" label="Custom special day occasion">
                      <Input
                        value={specialDayCustomLabel}
                        onChange={(e) => setSpecialDayCustomLabel(e.target.value)}
                        placeholder="Enter your occasion"
                        maxLength={120}
                        aria-label="Custom special day occasion"
                        className="h-10"
                      />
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
                      if (checked === true && error === "Please accept the Terms & Conditions and Privacy Policy to create your account.") {
                        setError(null);
                      }
                    }}
                    aria-describedby="terms-accepted-description"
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
            if (!next) navigate({ to: "/register", search: {} });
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
