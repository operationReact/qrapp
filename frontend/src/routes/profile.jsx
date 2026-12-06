import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Navbar from "@/components/shared/Navbar";
import SocialAccount from "@/components/SocialAccount";
import MobileMenu from "@/components/shared/MobileMenu";
import { updateCurrentUser, deleteCurrentUser } from "@/services/auth-service";
import { getAccountDeletionErrorMessage } from "@/lib/accountDeletion";
import { currentUserOptions } from "@/query/options/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { PasswordInput } from "@/components/ui/password-input";
import { ArrowLeft, ArrowRight, CalendarDays, ChevronRight, Headphones, KeyRound, LogOut, MapPin, Package, PartyPopper, ShieldCheck, Trophy, Wallet } from "lucide-react";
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
  if (socialIdentity) return <div className="page-shell bg-page pb-mobile-nav"><Navbar/><MobileMenu storefront/><main className="mx-auto w-full max-w-lg px-4 pb-28 pt-5"><h1 className="px-4 pb-3 text-xl font-bold">My Account</h1><SocialAccount/></main></div>;
  return <VerifiedProfilePage/>;
}
function VerifiedProfilePage() {
  const navigate = useNavigate();
  const { view } = Route.useSearch();
  const queryClient = useQueryClient();
  const { user, setUser } = useAuth();

  useEffect(() => {
    if (!user?.token) {
      navigate({ to: "/login", state: { from: "/profile" } });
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
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const deleteAccountMutation = useMutation({
    mutationFn: () => deleteCurrentUser(deletePassword),
    onSuccess: () => {
      setUser(null);
      queryClient.clear();
      navigate({ to: "/" });
    },
    onError: (err) => setDeleteError(getAccountDeletionErrorMessage(err)),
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
      if (!form.currentPassword || !form.newPassword || form.newPassword !== form.confirmPassword) {
        setError("Enter your current password and matching new passwords."); return;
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
    if (profile) setForm({
      name: profile.name || "", phone: profile.phone || "",
      dateOfBirth: profile.dateOfBirth || "", specialDate: profile.specialDate || "",
      specialDayType: profile.specialDayType || "", specialDayCustomLabel: profile.specialDayCustomLabel || "",
      defaultLocationId: profile.defaultLocation?.id ? String(profile.defaultLocation.id) : "",
      customerCompanyId: profile.customerCompany?.id ? String(profile.customerCompany.id) : "",
      currentPassword: "", newPassword: "", confirmPassword: "",
    });
    navigate({ to: "/profile", search: { view: next } });
  }

  const info = profile || user?.info;
  const phone = info?.phone || "";
  const maskedPhone = phone.length > 4 ? "••••••" + phone.slice(-4) : phone;
  const panel = "rounded-2xl border border-black/[0.06] bg-white";
  const title = { account: "My Account", edit: "Edit profile", celebrations: "Birthdays & special days", security: "Account & security" }[view];

  return (
    <div className="page-shell bg-[#faf8f4] pb-mobile-nav">
      <Navbar />
      <main className="mx-auto w-full max-w-2xl space-y-4 px-4 pb-28 pt-5 sm:px-6 sm:pt-8">
        <header className="flex items-center gap-3">
          {view !== "account" && <button type="button" aria-label="Back to account" disabled={saving || deleteAccountMutation.isPending} onClick={() => openView("account")} className="grid size-11 shrink-0 place-items-center rounded-full border bg-white"><ArrowLeft size={20}/></button>}
          <div><h1 className="text-2xl font-bold tracking-tight text-[#242321]">{title}</h1><p className="mt-0.5 text-sm text-muted-foreground">{view === "account" ? "Your food, your workplace, your rewards." : "Manage your account preferences."}</p></div>
        </header>
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {success && <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700">{success}</div>}
        {isError && <div role="alert" className="rounded-xl border border-red-200 bg-white p-3 text-sm">Unable to load your profile. <button type="button" onClick={() => refetch()} className="font-semibold text-primary underline">Retry</button></div>}
        {view === "account" ? <>
          <section className={panel + " p-4"}>
            <div className="flex items-center gap-3">
              <span className="grid size-14 shrink-0 place-items-center rounded-full bg-primary/10 text-xl font-bold text-primary">{initials}</span>
              <div className="min-w-0 flex-1"><p className="truncate text-base font-bold">{info?.name || "Your profile"}</p><p className="text-sm text-muted-foreground">{maskedPhone || "Your mobile number"}</p></div>
              <button type="button" onClick={() => openView("edit")} className="min-h-11 shrink-0 rounded-xl border border-primary/20 px-3 text-sm font-semibold text-primary">Edit profile</button>
            </div>
            <button type="button" onClick={() => openView("edit")} className="mt-3 flex min-h-12 w-full items-center gap-3 border-t border-gray-100 pt-3 text-left">
              <MapPin size={19} className="shrink-0 text-primary"/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{info?.defaultLocation?.name || "Choose your workplace"}</span><span className="block truncate text-xs text-muted-foreground">{info?.customerCompany?.name || "Select your company"}</span></span><ChevronRight size={16} className="shrink-0 text-gray-400"/>
            </button>
          </section>
          <Link to="/milestones" className="relative block overflow-hidden rounded-2xl bg-[#252321] p-5 text-white motion-safe:animate-in motion-safe:fade-in">
            <div className="relative z-10 flex items-center gap-4"><div className="min-w-0 flex-1"><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#e5c58d]">BRO &amp; BRO REWARDS</p><h2 className="mt-1 text-lg font-bold">Good food. Great rewards.</h2><p className="mt-1 text-xs text-[#d1ccc5]">Explore your milestones and benefits.</p><span className="mt-3 flex items-center gap-1 text-sm font-semibold text-[#e5c58d]">View my rewards <ArrowRight size={15}/></span></div><Trophy size={46} strokeWidth={1.5} className="shrink-0 text-[#e5c58d]"/></div>
          </Link>
          <div className="grid grid-cols-2 gap-3">
            {[{to:"/orders",label:"My Orders",description:"Order history",Icon:Package},{to:"/party-orders",label:"Party Orders",description:"Manage celebrations",Icon:PartyPopper}].map(({to,label,description,Icon}) => <Link key={to} to={to} className={panel+" flex min-w-0 flex-col gap-1.5 p-4 transition-colors hover:border-primary/30"}><Icon size={22} className="mb-1 text-primary"/><span className="text-sm font-semibold">{label}</span><span className="text-xs text-muted-foreground">{description}</span></Link>)}
          </div>
          <section aria-label="Preferences and support">
            <h2 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Preferences &amp; support</h2>
            <div className={panel+" divide-y divide-gray-100 overflow-hidden"}>
              <Link to="/wallet" className="flex min-h-12 items-center gap-3 px-4 py-3 text-sm font-medium"><Wallet size={19} className="text-gray-600"/><span className="flex-1">Wallet</span><ChevronRight size={16} className="text-gray-400"/></Link>
              {[{label:"Birthdays & special days",Icon:CalendarDays,next:"celebrations"},{label:"Account & security",Icon:ShieldCheck,next:"security"}].map(({label,Icon,next}) => <button key={next} type="button" onClick={() => openView(next)} className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium"><Icon size={19} className="text-gray-600"/><span className="flex-1">{label}</span><ChevronRight size={16} className="text-gray-400"/></button>)}
              <a href="mailto:admin@broandbro.in" className="flex min-h-12 items-center gap-3 px-4 py-3 text-sm font-medium"><Headphones size={19} className="text-gray-600"/><span className="flex-1">Help &amp; support</span><ChevronRight size={16} className="text-gray-400"/></a>
            </div>
          </section>
          <button type="button" onClick={() => {setUser(null); queryClient.clear(); navigate({to:"/login"});}} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary/10 text-sm font-semibold text-primary"><LogOut size={18}/>Log out</button>
          <p className="text-center text-xs text-muted-foreground">BRO &amp; BRO · Food Court</p>
        </> : <>
          {view === "celebrations" && <section className="rounded-2xl bg-[#fff0e7] p-4"><CalendarDays className="mb-2 text-primary" size={24}/><h2 className="font-bold">Every special day deserves great food.</h2><p className="mt-1 text-sm text-muted-foreground">Add your birthday and a special occasion. These details are optional.</p></section>}
          {isLoading || !profile ? <p className="rounded-2xl bg-white p-5 text-sm text-muted-foreground">{isLoading ? "Loading your details…" : "Profile details are unavailable."}</p> : <section className={panel+" p-4 sm:p-5"}>
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">{view === "security" ? <><KeyRound size={17} className="text-primary"/>Change password</> : view === "edit" ? "Personal & workplace information" : "Your celebrations"}</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              {view === "security" ? (
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <label htmlFor="current-password" className="text-sm font-medium">Current Password</label>
                        <PasswordInput
                          id="current-password"
                          value={form.currentPassword}
                          onChange={handleChange("currentPassword")}
                          placeholder="Current password"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="new-password" className="text-sm font-medium">New Password</label>
                        <PasswordInput
                          id="new-password"
                          value={form.newPassword}
                          onChange={handleChange("newPassword")}
                          placeholder="New password"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="confirm-password" className="text-sm font-medium">Confirm Password</label>
                        <PasswordInput
                          id="confirm-password"
                          value={form.confirmPassword}
                          onChange={handleChange("confirmPassword")}
                          placeholder="Confirm password"
                        />
                      </div>
                    </div>

              ) : <>
                {/* Name + Phone — stacked on mobile, 2-col on md */}
                <div className="grid gap-3 sm:grid-cols-2">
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
                      id="phone" name="phone"
                      value={form.phone}
                      onChange={handleChange("phone")}
                      placeholder="10-digit mobile number"
                    />
                  </div>
                  </>}
                  {view === "celebrations" && <>
                  <div className="space-y-1.5">
                    <label htmlFor="date-of-birth" className="text-sm font-medium">Date of Birth</label>
                    <Input
                      id="date-of-birth"
                      name="dateOfBirth"
                      type="date"
                      value={form.dateOfBirth}
                      max={new Date().toISOString().slice(0, 10)}
                      onChange={handleChange("dateOfBirth")}
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-sm font-medium">
                      Special occasion <span className="text-muted-foreground">(optional)</span>
                    </label>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Input
                        type="date"
                        value={form.specialDate}
                        onChange={handleChange("specialDate")}
                        aria-label="Special occasion date"
                      />
                      <select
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

                {view === "edit" && <div className="grid gap-3 sm:grid-cols-2">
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
              <Button type="submit" disabled={saving || (view === "security" && (!form.currentPassword || !form.newPassword || !form.confirmPassword))} className="min-h-11 w-full rounded-xl">{saving ? "Saving…" : view === "security" ? "Update password" : "Save changes"}</Button>
            </form>
          </section>}
          {view === "security" && <>
            <section className={panel+" divide-y divide-gray-100 overflow-hidden"}>
              <h2 className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Legal &amp; privacy</h2>
              <Link to="/terms-and-conditions" className="flex min-h-12 items-center justify-between px-4 text-sm font-medium">Terms &amp; conditions <ChevronRight size={16} className="text-gray-400"/></Link>
              <Link to="/privacy-policy" className="flex min-h-12 items-center justify-between px-4 text-sm font-medium">Privacy policy <ChevronRight size={16} className="text-gray-400"/></Link>
            </section>
          <section className="rounded-xl bg-white border border-red-100 p-4 shadow-sm">
            <h2 className="text-sm font-semibold text-red-700">Delete account</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Permanently delete your account and personal details. Order, payment and tax records are kept as required by law.
            </p>
            {!showDeleteAccount ? (
              <Button
                type="button"
                variant="outline"
                className="mt-3 border-red-200 text-red-700 hover:bg-red-50"
                onClick={() => setShowDeleteAccount(true)}
              >
                Delete my account
              </Button>
            ) : (
              <form onSubmit={handleDeleteAccount} className="mt-3 space-y-3">
                <div className="space-y-1.5">
                  <label htmlFor="delete-account-password" className="text-sm font-medium">Confirm your password</label>
                  <PasswordInput
                    id="delete-account-password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Password"
                    autoComplete="current-password"
                  />
                </div>
                <label className="flex items-start gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={deleteConfirmed}
                    onChange={(e) => setDeleteConfirmed(e.target.checked)}
                  />
                  I understand this cannot be undone and I will be signed out.
                </label>
                {deleteError && <p className="text-sm text-red-600">{deleteError}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    disabled={!deleteConfirmed || !deletePassword || deleteAccountMutation.isPending}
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
      <MobileMenu storefront />
    </div>
  );
}
