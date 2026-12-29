import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRingingIcon, BellSlashIcon } from "@phosphor-icons/react";
import { alertsOn, alertSupport, turnAlertsOff, turnAlertsOn } from "@/lib/deviceAlerts";
import "@/styles/device-alerts.css";

const KEY = ["device-alerts"];

/** Turns party alerts on for the phone or computer in use. */
export default function DeviceAlerts() {
  const client = useQueryClient(), [support] = useState(() => alertSupport());
  const state = useQuery({ queryKey: KEY, queryFn: alertsOn, enabled: support === "ready", retry: false, staleTime: Infinity });
  const change = useMutation({ mutationFn: on => (on ? turnAlertsOn() : turnAlertsOff()), onSuccess: now => client.setQueryData(KEY, now) });
  if (support === "none" || (support === "ready" && state.isPending)) return null;
  const blocked = support === "blocked" || state.data === "blocked", on = state.data === "on";
  return <section className="da" data-on={on || undefined} aria-label="Party alerts">
    {on ? <BellRingingIcon weight="fill" aria-hidden="true" /> : blocked ? <BellSlashIcon weight="fill" aria-hidden="true" /> : <BellRingingIcon weight="duotone" aria-hidden="true" />}
    <div><b>{on ? "Alerts are on for this device" : support === "install" ? "Get party alerts on this iPhone" : blocked ? "Alerts are blocked on this device" : "Know at once when a party comes in"}</b>
      <p>{on ? "You also get an email." : support === "install" ? "In Safari, tap Share, then Add to Home Screen. Open Bro & Bro from there and turn alerts on." : blocked ? "Allow notifications for broandbro.in in your browser’s settings, then open this page again." : "We’ll alert this device, even when the app is closed."}</p>
      {change.isError && <p role="alert">That didn’t work. Check your connection and try again.</p>}</div>
    {support === "ready" && !blocked && <button type="button" disabled={change.isPending} onClick={() => change.mutate(!on)}>{change.isPending ? "Wait…" : on ? "Turn off" : "Turn on"}</button>}
  </section>;
}
