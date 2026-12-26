import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useRouter, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import BackLink from "@/components/shared/BackLink";
import Navbar from "@/components/shared/Navbar";
import SocialAccount from "@/components/SocialAccount";
import { updateCurrentUser, deleteCurrentUser, requestAccountDeletionCode } from "@/services/auth-service";
import { getAccountDeletionErrorMessage, getAccountDeletionErrorTitle, wrongDeletionField } from "@/lib/accountDeletion";
import { currentUserOptions } from "@/query/options/auth";
import { FieldNote, FormNotice } from "@/components/ui/form-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { PasswordInput } from "@/components/ui/password-input";
import { ArrowLeft, ArrowRight, Building2, CalendarDays, ChevronRight, FileText, Headphones, KeyRound, LogOut, MapPin, Package, PartyPopper, ShieldCheck, Trash2, UserRound, Wallet } from "lucide-react";
import "@/styles/customer-account.css";
import { cn } from "@/lib/utils";
import { apiClient } from "@/services";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { SPECIAL_DAY_TYPES } from "@/content/specialDayOptions";

export const Route = createFileRoute("/profile")({
  validateSearch: (search) => ({ view: ["edit", "celebrations", "security"].includes(search.view) ? search.view : "account" }),
  component: ProfilePage,
});

function ProfilePage() {
  const { socialIdentity } = useAuth();
  const { view } = Route.useSearch();
  if (socialIdentity) return <div className="page-shell bg-page"><Navbar/><main className="mx-auto w-full max-w-lg px-4 pb-5 pt-5"><h1 className="px-4 pb-3 text-xl font-bold">My Account</h1><SocialAccount/></main></div>;
  return <VerifiedProfilePage key={view}/>;
}
function VerifiedProfilePage() {
  const navigate = useNavigate();
  const router = useRouter();
  const { view } = Route.useSearch();
  const queryClient = useQueryClient();
  const { user, setUser } = useAuth();

  useEffect(() => {
    if (!user?.token) {
      navigate({ to: "/login", state: { from: "/profile" }, replace: true });
    }
  }, [user?.token, navigate]);

  const { data: profile, isLoading, isError, refetch } = useQuery({
    ...currentUserOptions,
    enabled: !!user?.token,
  });

  const [form, setForm] = useState({
    name: "",
    phone: "",
    dateOfBirth: "",
    specialDate: "",
    specialDayType: "",
    specialDayCustomLabel: "",
    defaultLocationId: "",
    customerCompanyId: "",
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });


  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteCode, setDeleteCode] = useState("");
  const [deleteWithCode, setDeleteWithCode] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleteErrorCode, setDeleteErrorCode] = useState("");
  const showDeleteError = (err) => { setDeleteErrorCode(err?.response?.data?.error || (err?.response ? "" : "offline")); setDeleteError(getAccountDeletionErrorMessage(err)); };
  // A wrong password or code is said under its field; anything else above the buttons.
  const deleteFieldError = deleteError && wrongDeletionField(deleteErrorCode) ? deleteError : "";

  const deleteAccountMutation = useMutation({
    mutationFn: () => deleteCurrentUser(deleteWithCode ? { otp: deleteCode } : { password: deletePassword }),
    onSuccess: () => {
      setUser(null);
      queryClient.clear();
      navigate({ to: "/" });
    },
    onError: showDeleteError,
  });

  // People who joined with Google or Apple may never have created a password.
  const deletionCodeMutation = useMutation({
    mutationFn: requestAccountDeletionCode,
    onMutate: () => setDeleteError(""),
    onSuccess: () => { setDeleteWithCode(true); setDeleteCode(""); },
    onError: showDeleteError,
  });

  const handleDeleteAccount = (event) => {
    event.preventDefault();
    setDeleteError("");
    deleteAccountMutation.mutate();
  };
  const [error, setError]     = useState("");
  const [success, setSuccess] = useState("");
  const locationComboboxAnchor = useComboboxAnchor();
  const companyComboboxAnchor = useComboboxAnchor();

  const locationsQuery = useQuery({
    queryKey: ["locations", "profile-edit"],
    enabled: !!user?.token,
    queryFn: async () => (await apiClient.get("/api/locations/public")).data || [],
  });
  const companiesQuery = useQuery({
    queryKey: ["customer-companies", "profile-edit", form.defaultLocationId],
    enabled: Boolean(form.defaultLocationId),
    queryFn: async () => (
      await apiClient.get(`/api/locations/${form.defaultLocationId}/customer-companies`)
    ).data || [],
  });

  useEffect(() => {
    if (profile) {
      // Profile data is the server-backed source for the editable form.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm((c) => ({
        ...c,
        name: profile.name || "",
        phone: profile.phone || "",
        dateOfBirth: profile.dateOfBirth || "",
        specialDate: profile.specialDate || "",
        specialDayType: profile.specialDayType || "",
        specialDayCustomLabel: profile.specialDayCustomLabel || "",
        defaultLocationId: profile.defaultLocation?.id ? String(profile.defaultLocation.id) : "",
        customerCompanyId: profile.customerCompany?.id ? String(profile.customerCompany.id) : "",
      }));
      setUser((c) => (c ? { ...c, info: profile } : c));
    }
  }, [profile, setUser]);

  const updateMutation = useMutation({
    mutationFn: updateCurrentUser,
    onSuccess: (data) => {
      setUser((c) => (c ? { ...c, info: data } : c));
      setForm((c) => ({
        ...c,
        name: data.name || "",
        phone: data.phone || "",
        dateOfBirth: data.dateOfBirth || "",
        specialDate: data.specialDate || "",
        specialDayType: data.specialDayType || "",
        specialDayCustomLabel: data.specialDayCustomLabel || "",
        defaultLocationId: data.defaultLocation?.id ? String(data.defaultLocation.id) : "",
        customerCompanyId: data.customerCompany?.id ? String(data.customerCompany.id) : "",
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      }));
      setSuccess(view === "security" ? "Password updated successfully." : "Changes saved successfully.");
      queryClient.invalidateQueries({ queryKey: currentUserOptions.queryKey });
    },
    onError: (err) => {
      const msg = err?.response?.data || "Failed to update profile.";
      setError(typeof msg === "string" ? msg : "Failed to update profile.");
    },
  });

  const saving = updateMutation.isPending;

  const handleChange = (key) => (e) => {
    setError(""); setSuccess("");
    setForm((c) => ({ ...c, [key]: e.target.value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setError(""); setSuccess("");
    if (view === "security") {
      if (!form.currentPassword || form.newPassword.length < 8 || form.newPassword !== form.confirmPassword) {
        setError("Enter your current password and matching new passwords of at least 8 characters."); return;
      }
      updateMutation.mutate({ currentPassword: form.currentPassword, newPassword: form.newPassword });
      return;
    }
    if (!form.phone.trim()) { setError("Phone number is required."); return; }
    const payload = {
      name: form.name,
      phone: form.phone,
      dateOfBirth: form.dateOfBirth || undefined,
      specialDate: form.specialDate || null,
      specialDayType: form.specialDayType || null,
      ...(form.specialDayType === "Other"
        ? { specialDayCustomLabel: form.specialDayCustomLabel.trim() || null }
        : { specialDayCustomLabel: null }),
      defaultLocationId: form.defaultLocationId ? Number(form.defaultLocationId) : undefined,
      customerCompanyId: form.customerCompanyId ? Number(form.customerCompanyId) : undefined,
    };
    updateMutation.mutate(payload);
  };

  const initials = useMemo(() => {
    const src = (profile?.name || user?.info?.name || user?.info?.phone || "U").trim();
    return src.slice(0, 1).toUpperCase();
  }, [profile, user]);


  function openView(next) {
    setError(""); setSuccess("");
    setShowDeleteAccount(false); setDeletePassword(""); setDeleteConfirmed(false); setDeleteError("");
    navigate({ to: "/profile", search: { view: next } });
  }

  const info = profile || user?.info;
  const phone = info?.phone || "";
  const maskedPhone = phone.length > 4 ? "••••••" + phone.slice(-4) : phone;
  const panel = "bb-account-panel";
  const title = { account: "My Account", edit: "Edit profile", celebrations: "Birthdays & special days", security: "Account & security" }[view];

  return (
    <div className="page-shell bb-account-shell">
      <Navbar />
      <main className="bb-account-main" data-testid="customer-account" data-view={view}>
        <header className="bb-account-title">
          {view === "account" && <BackLink to="/" aria-label="Back" className="bb-account-back"><ArrowLeft size={22}/></BackLink>}
          {view !== "account" && <button type="button" aria-label="Back to account" disabled={saving || deleteAccountMutation.isPending} onClick={() => router.history.canGoBack() ? router.history.back() : openView("account")} className="bb-account-back"><ArrowLeft size={22}/></button>}
          <div><h1>{title}</h1><p>{{account:"Your food, your workplace, your rewards.",edit:"Update your personal and workplace details.",celebrations:"Add optional dates to personalize your celebrations.",security:"Manage password, privacy, and account actions."}[view]}</p></div>
        </header>
        {error && <FormNotice title="Not saved yet">{error}</FormNotice>}
        {success && <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700">{success}</div>}
        {isError && <FormNotice title="Couldn’t load your profile" action={<button type="button" onClick={() => refetch()}>Try again</button>}>Check your internet connection.</FormNotice>}
        {view === "account" ? <>
          <section className={panel+" bb-account-profile"}>
            <div className="bb-account-person">
              <span className="bb-account-avatar">{initials}</span>
              <div className="bb-account-person-copy"><strong>{info?.name || "Your profile"}</strong><small>{maskedPhone || "Your mobile number"}</small></div>
              <button type="button" onClick={() => openView("edit")} className="bb-account-edit">Edit profile</button>
            </div>
            <button type="button" onClick={() => openView("edit")} className="bb-account-work">
              <MapPin size={19}/><span><strong>{info?.defaultLocation?.name || "Choose your workplace"}</strong><small>{info?.customerCompany?.name || "Select your company"}</small></span><ChevronRight size={16} className="bb-account-chevron"/>
            </button>
          </section>
          <Link to="/milestones" className="bb-account-rewards" data-testid="account-rewards">
            <div className="bb-account-rewards-copy">
              <p className="bb-account-eyebrow">BRO &amp; BRO REWARDS</p>
              <h2>Good food. Great rewards.</h2>
              <p className="bb-account-rewards-description">Explore your milestones and benefits</p>
              <span className="bb-account-rewards-cta">View my rewards <ArrowRight size={14}/></span>
            </div>
            <svg className="bb-account-trophy" viewBox="0 0 100 104" aria-hidden="true">
              <defs><linearGradient id="bb-account-gold" x1="0" x2="1" y1="0" y2=".6"><stop stopColor="#fff2a2"/><stop offset=".42" stopColor="#e8ac34"/><stop offset=".72" stopColor="#a96816"/><stop offset="1" stopColor="#ffdb70"/></linearGradient></defs>
              <ellipse cx="50" cy="96" rx="43" ry="5" fill="#dca34d" opacity=".27"/>
              <path d="M28 25H17Q10 25 13 39Q16 50 32 54M72 25H83Q90 25 87 39Q84 50 68 54" stroke="#f3ca67" strokeWidth="5" fill="none"/>
              <path d="M27 17H73L70 44Q68 61 54 65V79H63V86H70V92H30V86H37V79H46V65Q32 61 30 44Z" fill="url(#bb-account-gold)" stroke="#f9d777" strokeWidth="1.5"/>
              <path d="M50 29L54 39L65 40L57 47L59 58L50 52L41 58L43 47L35 40L46 39Z" fill="#fff0a8"/>
              <path d="M17 58Q19 78 35 85M83 58Q81 78 65 85" stroke="#d9a849" strokeWidth="2" fill="none"/>
              {[0,1,2].map(i=><g key={i} fill="#e7bd61"><ellipse cx={17+i*5} cy={62+i*8} rx="3" ry="7" transform={`rotate(-36 ${17+i*5} ${62+i*8})`}/><ellipse cx={83-i*5} cy={62+i*8} rx="3" ry="7" transform={`rotate(36 ${83-i*5} ${62+i*8})`}/></g>)}
            </svg>
          </Link>
          <div className="bb-account-quick">
            {[{to:"/orders",label:"My Orders",description:"Order history",Icon:Package},{to:"/party-orders",label:"Party Orders",description:"Manage celebrations",Icon:PartyPopper}].map(({to,label,description,Icon}) => <Link key={to} to={to} className={panel}><Icon size={23}/><span className="bb-account-quick-copy"><strong>{label}</strong><small>{description}</small></span><ChevronRight size={14} className="bb-account-chevron"/></Link>)}
          </div>
          <section className={panel+" bb-account-group"} aria-label="Preferences and support">
            <h2>Preferences &amp; Support</h2>
            <Link to="/wallet" className="bb-account-row"><Wallet size={19}/><span>Wallet</span><ChevronRight size={16} className="bb-account-chevron"/></Link>
            {[{label:"Birthdays & special days",Icon:CalendarDays,next:"celebrations"},{label:"Account & security",Icon:ShieldCheck,next:"security"}].map(({label,Icon,next}) => <button key={next} type="button" onClick={() => openView(next)} className="bb-account-row"><Icon size={19}/><span>{label}</span><ChevronRight size={16} className="bb-account-chevron"/></button>)}
            <Link to="/support" className="bb-account-row"><Headphones size={19}/><span>Help &amp; support</span><ChevronRight size={16} className="bb-account-chevron"/></Link>
          </section>
          <button type="button" onClick={() => {setUser(null); queryClient.clear(); navigate({to:"/login", replace:true});}} className="bb-account-logout"><LogOut size={18}/>Log out</button>
        </> : <>
          {view === "celebrations" && <section className="bb-account-celebration"><CalendarDays size={26}/><span>Every special day deserves great food.</span></section>}
          {isLoading || !profile ? <p className="rounded-2xl bg-white p-5 text-sm text-muted-foreground">{isLoading ? "Loading your details…" : "Profile details are unavailable."}</p> : <section className={panel+" bb-account-form"}>
            <h2 className="bb-account-section-title">{view === "security" ? <><KeyRound/>Security</> : view === "edit" ? <><UserRound/>Personal information</> : <><CalendarDays/>Your celebrations</>}</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              {view === "security" ? (
                    <div className="grid gap-3">
                      <div className="space-y-1.5">
                        <label htmlFor="current-password" className="text-sm font-medium">Current Password</label>
                        <PasswordInput
                          id="current-password"
                          value={form.currentPassword}
                          onChange={handleChange("currentPassword")}
                          placeholder="Enter current password"
                          autoComplete="current-password"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="new-password" className="text-sm font-medium">New Password</label>
                        <PasswordInput
                          id="new-password"
                          value={form.newPassword}
                          onChange={handleChange("newPassword")}
                          placeholder="Enter new password"
                          autoComplete="new-password"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="confirm-password" className="text-sm font-medium">Confirm Password</label>
                        <PasswordInput
                          id="confirm-password"
                          value={form.confirmPassword}
                          onChange={handleChange("confirmPassword")}
                          placeholder="Re-enter new password"
                          autoComplete="new-password"
                          required
                        />
                      </div>
                    </div>

              ) : <>
                {/* Name + Phone — stacked on mobile, 2-col on md */}
                <div className="grid gap-3">
                  {view === "edit" && <>
                  <div className="space-y-1.5">
                    <label htmlFor="name" className="text-sm font-medium">Name</label>
                    <Input
                      id="name" name="name"
                      value={form.name}
                      onChange={handleChange("name")}
                      placeholder="Your name"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="phone" className="text-sm font-medium">Phone</label>
                    <Input
                      id="phone" name="phone" type="tel" autoComplete="tel"
                      value={form.phone}
                      onChange={handleChange("phone")}
                      placeholder="10-digit mobile number"
                    />
                  </div>
                  </>}
                  {view === "celebrations" && <>
                  <div className="space-y-1.5">
                    <label htmlFor="date-of-birth" className="text-sm font-medium">Birthday <span className="text-muted-foreground">(optional)</span></label>
                    <div className="bb-account-date">
                    <Input
                      id="date-of-birth"
                      name="dateOfBirth"
                      type="date"
                      value={form.dateOfBirth}
                      max={new Date().toISOString().slice(0, 10)}
                      onChange={handleChange("dateOfBirth")}
                    />
                    {!form.dateOfBirth && <span className="bb-account-date-placeholder" aria-hidden="true">Select your birthday</span>}
                    </div>
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <label htmlFor="special-day-type">Special day type <span className="text-muted-foreground">(optional)</span></label>
                    <div className="grid gap-2">
                      <select id="special-day-type"
                        value={form.specialDayType}
                        onChange={(event) => {
                          const specialDayType = event.target.value;
                          setError(""); setSuccess("");
                          setForm((current) => ({
                            ...current,
                            specialDayType,
                            specialDayCustomLabel: specialDayType === "Other"
                              ? current.specialDayCustomLabel
                              : "",
                          }));
                        }}
                        aria-label="Special Day occasion"
                        className="h-10 w-full rounded-xl border border-input bg-background px-3 text-base outline-none focus:ring-2 focus:ring-ring"
                      >
                        <option value="">Choose an occasion</option>
                        {SPECIAL_DAY_TYPES.map((type) => (
                          <option key={type} value={type}>{type}</option>
                        ))}
                      </select>
                      <label htmlFor="special-day-date">Special day date</label>
                      <div className="bb-account-date"><Input id="special-day-date" type="date" value={form.specialDate} onChange={handleChange("specialDate")} aria-label="Special occasion date"/>{!form.specialDate && <span className="bb-account-date-placeholder" aria-hidden="true">Select a date</span>}</div>
                    </div>
                    {form.specialDayType === "Other" && (
                      <Input
                        value={form.specialDayCustomLabel}
                        onChange={handleChange("specialDayCustomLabel")}
                        placeholder="Enter your occasion"
                        maxLength={120}
                        aria-label="Custom special day occasion"
                      />
                    )}
                  </div>
                  </>}
                </div>

                {view === "edit" && <div className="grid gap-3">
                  <h2 className="bb-account-section-title bb-account-workplace-title"><Building2/>Workplace</h2>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Location</label>
                    <Combobox
                      items={(locationsQuery.data || []).map((location) => location.name)}
                      value={(locationsQuery.data || []).find((location) => String(location.id) === form.defaultLocationId)?.name || ""}
                      onValueChange={(value) => {
                        const location = (locationsQuery.data || []).find((item) => item.name === value);
                        setError(""); setSuccess("");
                        setForm((c) => ({
                          ...c,
                          defaultLocationId: location ? String(location.id) : "",
                          customerCompanyId: "",
                        }));
                      }}
                    >
                      <div ref={locationComboboxAnchor}>
                        <ComboboxInput placeholder="Search location" className="h-10" />
                      </div>
                      <ComboboxContent anchor={locationComboboxAnchor}>
                        <ComboboxEmpty>No matching locations.</ComboboxEmpty>
                        <ComboboxList>
                          {(locationsQuery.data || []).map((location) => (
                            <ComboboxItem key={location.id} value={location.name}>{location.name}</ComboboxItem>
                          ))}
                        </ComboboxList>
                      </ComboboxContent>
                    </Combobox>
                    {!form.defaultLocationId && (
                      <div className="max-h-40 overflow-y-auto rounded-lg border border-gray-100 bg-gray-50/60">
                        {locationsQuery.isLoading && (
                          <p className="px-3 py-2 text-xs text-muted-foreground">Loading locations...</p>
                        )}
                        {!locationsQuery.isLoading && !locationsQuery.data?.length && (
                          <p className="px-3 py-2 text-xs text-muted-foreground">No locations available.</p>
                        )}
                        {(locationsQuery.data || []).map((location) => (
                          <button
                            key={location.id}
                            type="button"
                            onClick={() => {
                              setError(""); setSuccess("");
                              setForm((c) => ({
                                ...c,
                                defaultLocationId: String(location.id),
                                customerCompanyId: "",
                              }));
                            }}
                            className="flex min-h-10 w-full items-center px-3 text-left text-sm text-foreground transition-colors hover:bg-white"
                          >
                            {location.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Customer Company</label>
                    <Combobox
                      items={(companiesQuery.data || []).map((company) => company.name)}
                      value={(companiesQuery.data || []).find((company) => String(company.id) === form.customerCompanyId)?.name || ""}
                      onValueChange={(value) => {
                        const company = (companiesQuery.data || []).find((item) => item.name === value);
                        setError(""); setSuccess("");
                        setForm((c) => ({ ...c, customerCompanyId: company ? String(company.id) : "" }));
                      }}
                    >
                      <div ref={companyComboboxAnchor}>
                        <ComboboxInput
                          placeholder={form.defaultLocationId ? "Search company" : "Select location first"}
                          className="h-10"
                          disabled={!form.defaultLocationId || companiesQuery.isLoading}
                        />
                      </div>
                      <ComboboxContent anchor={companyComboboxAnchor}>
                        <ComboboxEmpty>No matching companies.</ComboboxEmpty>
                        <ComboboxList>
                          {(companiesQuery.data || []).map((company) => (
                            <ComboboxItem key={company.id} value={company.name}>{company.name}</ComboboxItem>
                          ))}
                        </ComboboxList>
                      </ComboboxContent>
                    </Combobox>
                    {!form.customerCompanyId && (
                      <div className="max-h-40 overflow-y-auto rounded-lg border border-gray-100 bg-gray-50/60">
                      {!form.defaultLocationId && (
                        <p className="px-3 py-2 text-xs text-muted-foreground">Select a location first.</p>
                      )}
                      {form.defaultLocationId && companiesQuery.isLoading && (
                        <p className="px-3 py-2 text-xs text-muted-foreground">Loading companies...</p>
                      )}
                      {form.defaultLocationId && !companiesQuery.isLoading && !companiesQuery.data?.length && (
                        <p className="px-3 py-2 text-xs text-muted-foreground">No companies available.</p>
                      )}
                      {(companiesQuery.data || []).map((company) => (
                        <button
                          key={company.id}
                          type="button"
                          onClick={() => {
                            setError(""); setSuccess("");
                            setForm((c) => ({ ...c, customerCompanyId: String(company.id) }));
                          }}
                          className={cn(
                            "flex min-h-10 w-full items-center px-3 text-left text-sm transition-colors hover:bg-white",
                            String(company.id) === form.customerCompanyId
                              ? "bg-white font-medium text-primary"
                              : "text-foreground",
                          )}
                        >
                          {company.name}
                        </button>
                      ))}
                      </div>
                    )}
                  </div>
                </div>}

              </>}
              <Button type="submit" disabled={saving || (view === "security" && (!form.currentPassword || !form.newPassword || !form.confirmPassword))} className="bb-account-save">{saving ? "Saving…" : view === "security" ? "Update password" : "Save changes"}</Button>
            </form>
          </section>}
          {view === "security" && <>
            <section className={panel+" bb-account-group"}>
              <h2 className="bb-account-section-title"><ShieldCheck/>Legal &amp; privacy</h2>
              <Link to="/terms-and-conditions" className="bb-account-row"><FileText size={19}/><span>Terms &amp; conditions</span><ChevronRight size={16} className="bb-account-chevron"/></Link>
              <Link to="/privacy-policy" className="bb-account-row"><ShieldCheck size={19}/><span>Privacy policy</span><ChevronRight size={16} className="bb-account-chevron"/></Link>
            </section>
          <section className="bb-account-danger">
            <h2 className="bb-account-section-title"><Trash2/>Delete account</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Permanently delete your account and personal details. Order, payment and tax records are kept as required by law.
            </p>
            {!showDeleteAccount ? (
              <Button
                type="button"
                variant="outline"
                className="mt-3 bb-account-delete"
                onClick={() => setShowDeleteAccount(true)}
              >
                Delete my account
              </Button>
            ) : (
              <form onSubmit={handleDeleteAccount} className="bb-account-delete-form">
                {deleteWithCode ? <div className="space-y-1.5">
                  <label htmlFor="delete-account-code">Enter the 6-digit code we sent to your WhatsApp</label>
                  <Input
                    id="delete-account-code"
                    value={deleteCode}
                    onChange={(e) => { setDeleteCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setDeleteError(""); }}
                    aria-invalid={!!deleteFieldError || undefined}
                    aria-describedby={deleteFieldError ? "delete-account-error" : undefined}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="6-digit code"
                  />
                  <FieldNote id="delete-account-error">{deleteFieldError}</FieldNote>
                  <button type="button" className="min-h-11 text-sm font-medium underline" disabled={deletionCodeMutation.isPending} onClick={() => deletionCodeMutation.mutate()}>
                    {deletionCodeMutation.isPending ? "Sending…" : "Send a new code"}
                  </button>
                </div> : <div className="space-y-1.5">
                  <label htmlFor="delete-account-password">Confirm your password</label>
                  <PasswordInput
                    id="delete-account-password"
                    value={deletePassword}
                    onChange={(e) => { setDeletePassword(e.target.value); setDeleteError(""); }}
                    aria-invalid={!!deleteFieldError || undefined}
                    aria-describedby={deleteFieldError ? "delete-account-error" : undefined}
                    placeholder="Password"
                    autoComplete="current-password"
                  />
                  <FieldNote id="delete-account-error">{deleteFieldError}</FieldNote>
                  <button type="button" className="min-h-11 text-left text-sm font-medium underline" disabled={deletionCodeMutation.isPending} onClick={() => deletionCodeMutation.mutate()}>
                    {deletionCodeMutation.isPending ? "Sending a code…" : "No password? Get a WhatsApp code instead"}
                  </button>
                </div>}
                <label className="flex items-start gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={deleteConfirmed}
                    onChange={(e) => setDeleteConfirmed(e.target.checked)}
                  />
                  I understand this cannot be undone and I will be signed out.
                </label>
                {deleteError && !deleteFieldError && <FormNotice title={getAccountDeletionErrorTitle(deleteErrorCode)} kind={deleteErrorCode === "offline" ? "offline" : "error"}>{deleteError}</FormNotice>}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    disabled={!deleteConfirmed || (deleteWithCode ? deleteCode.length !== 6 : !deletePassword) || deleteAccountMutation.isPending}
                    className="bg-red-600 hover:bg-red-700 text-white"
                  >
                    {deleteAccountMutation.isPending ? "Deleting…" : "Permanently delete account"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setShowDeleteAccount(false);
                      setDeletePassword("");
                      setDeleteCode("");
                      setDeleteWithCode(false);
                      setDeleteConfirmed(false);
                      setDeleteError("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </section>


          </>}
        </>}
      </main>

    </div>
  );
}
