import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { PartnerScene } from "./PartnerScene";
import { useAuth } from "@/context/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { themeOf } from "@/lib/partnerOnboarding";
import { setUserAuth } from "@/services";
import { loginUser, updateCurrentUser } from "@/services/auth-service";
import { getPartnerWelcome } from "@/services/partner-service";
import "@/styles/partner-onboarding.css";

/** Opening day: the partner signed in with the password we emailed and now chooses their own. */
export function FirstPassword() {
  const navigate = useNavigate(), { user, setUser } = useAuth();
  const welcome = useQuery({ queryKey: ["partner-welcome", user?.id], queryFn: getPartnerWelcome, retry: 1, enabled: Boolean(user?.token) });
  const [password, setPassword] = useState(""), [again, setAgain] = useState(""), [problem, setProblem] = useState(null), [busy, setBusy] = useState(false);
  const first = (user?.name || "").trim().split(/\s+/)[0];
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const wrong = password.length < 10 ? ["password", "Use at least 10 characters."] : new TextEncoder().encode(password).length > 72 ? ["password", "Use a shorter password."] : password !== again ? ["again", "The two passwords don't match."] : null;
    if (wrong) { setProblem(wrong); document.getElementById(`po-${wrong[0]}`)?.focus(); return; }
    setBusy(true); setProblem(null);
    try {
      await updateCurrentUser({ newPassword: password });
      const session = await loginUser({ phone: user.phone, password, portal: "partner" });
      setUserAuth(session.token); setUser({ ...session.user, token: session.token });
      navigate({ to: "/partner", replace: true });
    } catch (error) {
      const code = typeof error?.response?.data === "string" ? error.response.data : "";
      setProblem([code === "strong_password_required" ? "password" : "form", code === "strong_password_required" ? "Choose one that's different from the password we emailed." : !error?.response ? "Check your internet connection and try again." : "It wasn't saved. Please try again."]);
    } finally { setBusy(false); }
  }
  const field = (id, label, value, change, hint) => <label className="po-field po-full">{label}<input id={`po-${id}`} type="password" autoComplete="new-password" maxLength={72} value={value} aria-invalid={problem?.[0] === id || undefined} onChange={event => { setProblem(null); change(event.target.value); }} />{problem?.[0] === id ? <span className="po-bad" role="alert">{problem[1]}</span> : hint && <span>{hint}</span>}</label>;

  return <main className="po is-big is-first">
    <section className="po-stage"><header className="po-top"><img className="po-logo" src="/email/logo-white.png" alt="Bro & Bro" /></header>
      <div className="po-title"><h1>Welcome in{first && `, ${first}`}.</h1></div>
      {welcome.isPending ? <div className="ps-space" /> : <PartnerScene film="open" theme={themeOf(welcome.data || {})} label="Your food court is open and full of people" />}</section>
    <form className="po-sheet" noValidate onSubmit={save}><div className="po-body"><p className="po-lead">Choose your own password. The one we emailed stops working after this.</p>
      <div className="po-grid">{field("password", "New password", password, setPassword, "At least 10 characters")}{field("again", "New password again", again, setAgain)}</div>{problem?.[0] === "form" && <p role="alert" className="po-bad">{problem[1]}</p>}</div>
      <footer className="po-foot"><button type="submit" className="po-main" disabled={busy}>{busy ? "Saving…" : "Save and open my account"}</button></footer></form>
  </main>;
}
