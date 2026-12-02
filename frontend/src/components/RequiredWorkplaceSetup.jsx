import { useEffect, useState } from "react";
import { apiClient } from "@/services";
import { updateCurrentUser } from "@/services/auth-service";
import { validateLocationCompanySelection } from "@/lib/authRegistrationFlow";
import { extractApiError } from "@/lib/apiError";
import { Button } from "@/components/ui/button";
import "@/styles/google-workplace-onboarding.css";

export default function RequiredWorkplaceSetup({ user, onComplete, onSignOut }) {
  const [locationId, setLocationId] = useState(user.defaultLocation?.active === false ? "" : String(user.defaultLocation?.id || ""));
  const [companyId, setCompanyId] = useState("");
  const [locations, setLocations] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [loadingCompanies, setLoadingCompanies] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingLocations(true);
    apiClient.get("/api/locations/public").then(({ data }) => {
      if (!active) return;
      const items = Array.isArray(data) ? data : (data?.content || data?.data || data?.locations || []);
      setLocations(items.filter(item => item.active !== false && item.isActive !== false));
    }).catch(() => {
      if (active) setError("Unable to load food courts. Please try again.");
    }).finally(() => {
      if (active) setLoadingLocations(false);
    });
    return () => { active = false; };
  }, [retry]);

  useEffect(() => {
    let active = true;
    setCompanies([]);
    setCompanyId("");
    if (!locationId) {
      setLoadingCompanies(false);
      return () => { active = false; };
    }
    setLoadingCompanies(true);
    apiClient.get("/api/locations/" + encodeURIComponent(locationId) + "/customer-companies")
      .then(({ data }) => {
        if (active) setCompanies(Array.isArray(data) ? data : []);
      }).catch(() => {
        if (active) setError("Unable to load companies. Please try again.");
      }).finally(() => {
        if (active) setLoadingCompanies(false);
      });
    return () => { active = false; };
  }, [locationId, retry]);

  const submit = async (event) => {
    event.preventDefault();
    const validation = validateLocationCompanySelection({ locationId, companyId, locations, companies });
    if (validation) {
      setError(validation);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const profile = await updateCurrentUser({
        defaultLocationId: Number(locationId),
        customerCompanyId: Number(companyId),
      });
      if (!profile?.defaultLocation?.id || !profile?.customerCompany?.id) {
        throw new Error("Incomplete workplace profile");
      }
      localStorage.setItem("active-location", JSON.stringify({ ...profile.defaultLocation, selectedByUser: true }));
      onComplete(profile);
    } catch (err) {
      setError(extractApiError(err, "Could not save your workplace. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const phone = String(user.phone || "");
  const maskedPhone = phone.length > 6
    ? phone.slice(0, 3) + "••••" + phone.slice(-3)
    : "Verified";

  return (
    <main className="google-workplace-page google-workplace-page--setup">
      <aside className="google-workplace-aside" aria-label="Workplace setup">
        <img src="/bro-logo.png" alt="Bro & Bro" />
        <span className="google-workplace-aside-kicker">ONE QUICK SETUP</span>
        <h2>Your food court, your way.</h2>
        <p>Choose your workplace once. We’ll use it to show the right menu, company offers, and ordering options.</p>
        <div className="google-workplace-aside-steps">
          <span><i>1</i> Choose your food court</span>
          <span><i>2</i> Select your company</span>
          <span><i>3</i> Start ordering</span>
        </div>
      </aside>

      <div className="google-workplace-layout google-workplace-card-wrap">
        <section className="google-workplace-card" aria-labelledby="google-workplace-title">
          <div className="google-workplace-topbar">
            <img src="/bro-logo.png" alt="Bro & Bro" className="google-workplace-logo" />
            <span className="google-workplace-provider">
              <span className="google-workplace-provider-dot" aria-hidden="true">✓</span>
              Signed in
            </span>
          </div>

          <div className="google-workplace-heading">
            <span className="google-workplace-eyebrow">YOUR WORKPLACE</span>
            <h1 id="google-workplace-title">Choose your workplace</h1>
            <p>Select your food court and company to continue.</p>
          </div>

          {error && (
            <div className="auth-form-error" role="alert" aria-live="polite">
              {error}{" "}
              <button type="button" className="auth-inline-retry" onClick={() => {
                setError("");
                setRetry(value => value + 1);
              }}>Try again</button>
            </div>
          )}

          <form className="google-workplace-fields" onSubmit={submit}>
            <label htmlFor="required-location" className="google-workplace-field-label">Location</label>
            <select
              className="google-workplace-select"
              id="required-location"
              required
              disabled={loadingLocations || saving}
              value={locationId}
              onChange={event => {
                setLocationId(event.target.value);
                setCompanyId("");
                setError("");
              }}
            >
              <option value="">{loadingLocations ? "Loading locations..." : "Choose your location"}</option>
              {locations.map(item => (
                <option key={item.id} value={String(item.id)}>{item.name || item.title}</option>
              ))}
            </select>

            <label htmlFor="required-company" className="google-workplace-field-label">Company</label>
            <select
              className="google-workplace-select"
              id="required-company"
              required
              disabled={!locationId || loadingCompanies || saving}
              value={companyId}
              onChange={event => {
                setCompanyId(event.target.value);
                setError("");
              }}
            >
              <option value="">
                {loadingCompanies ? "Loading companies..." : "Choose your company"}
              </option>
              {companies.map(item => (
                <option key={item.id} value={String(item.id)}>{item.name}</option>
              ))}
            </select>

            {!locationId && <p className="google-workplace-hint">Choose a location first.</p>}
            {locationId && !loadingCompanies && companies.length === 0 && (
              <p className="google-workplace-hint">No companies are available for this location. Choose another location or contact Bro & Bro.</p>
            )}

            <div className="google-workplace-phone-status" role="status">
              <span aria-hidden="true">✓</span>
              <strong>WhatsApp number verified</strong>
              <span>{maskedPhone}</span>
            </div>

            <p className="google-workplace-note">You can change your workplace later in your profile.</p>
            <Button
              type="submit"
              className="google-workplace-action"
              disabled={saving || loadingLocations || loadingCompanies || !locationId || !companyId}
            >
              {saving ? "Saving..." : "Continue"}
              {!saving && <span aria-hidden="true">→</span>}
            </Button>
          </form>

          <button type="button" className="google-workplace-signout" onClick={onSignOut}>Sign out</button>
        </section>
      </div>
    </main>
  );
}
