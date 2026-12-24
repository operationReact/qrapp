import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FlagIcon, ProhibitIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { extractApiError } from "@/lib/apiError";
import { blockHallPhotoOwner, reportHallPhoto } from "@/services/hall-of-happiness-service";
import "@/styles/photo-safety.css";

// Ids must match HallSafetyService.REASONS on the server.
const REASONS = [
  ["INAPPROPRIATE", "It's offensive or inappropriate"],
  ["NO_PERMISSION", "It shows me or someone else without permission"],
  ["SPAM", "It's spam or misleading"],
  ["OTHER", "Something else"],
];

/** Report a customer's photo, or block the person who shared it. */
export default function PhotoSafetyActions({ photo, initialStep = "menu", onDone }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(initialStep);
  const [reason, setReason] = useState("");

  const action = useMutation({
    mutationFn: (kind) => kind === "block" ? blockHallPhotoOwner(photo.id) : reportHallPhoto(photo.id, reason),
    onSuccess: (_, kind) => {
      if (kind === "block") {
        queryClient.invalidateQueries({ queryKey: ["hall-of-happiness"] });
        toast.success("Blocked. You won't see this person's photos any more.");
      } else {
        toast.success("Thanks. Our team will check this photo.");
      }
      onDone?.();
    },
    onError: (error) => toast.error(error?.response?.status === 400
      ? extractApiError(error) : "That didn't work. Please try again."),
  });

  if (photo?.sourceType !== "CUSTOMER") return null;

  if (step !== "menu" && !user?.token) {
    return (
      <section className="bb-photo-safety" aria-label="Sign in to continue">
        <p>Sign in to report photos or block people.</p>
        <div className="bb-photo-safety-actions">
          <button type="button" className="is-primary" onClick={() => { onDone?.(); navigate({ to: "/login", state: { from: "/hall-of-happiness" } }); }}>Sign in</button>
          <button type="button" onClick={() => setStep("menu")}>Cancel</button>
        </div>
      </section>
    );
  }

  if (step === "report") {
    return (
      <section className="bb-photo-safety" aria-label="Report photo">
        <fieldset>
          <legend>Why are you reporting this photo?</legend>
          {REASONS.map(([id, label]) => (
            <label key={id}>
              <input type="radio" name="photo-report-reason" value={id} checked={reason === id} onChange={() => setReason(id)} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <div className="bb-photo-safety-actions">
          <button type="button" className="is-primary" disabled={!reason || action.isPending} onClick={() => action.mutate("report")}>{action.isPending ? "Sending…" : "Send report"}</button>
          <button type="button" disabled={action.isPending} onClick={() => setStep("menu")}>Cancel</button>
        </div>
      </section>
    );
  }

  if (step === "block") {
    return (
      <section className="bb-photo-safety" aria-label="Block this person">
        <p><strong>Block this person?</strong> You won&apos;t see any photos they share. They won&apos;t be told.</p>
        <div className="bb-photo-safety-actions">
          <button type="button" className="is-primary" disabled={action.isPending} onClick={() => action.mutate("block")}>{action.isPending ? "Blocking…" : "Block"}</button>
          <button type="button" disabled={action.isPending} onClick={() => setStep("menu")}>Cancel</button>
        </div>
      </section>
    );
  }

  return (
    <div className="bb-photo-safety bb-photo-safety-actions">
      <button type="button" onClick={() => setStep("report")}><FlagIcon size={16} aria-hidden="true" />Report photo</button>
      <button type="button" onClick={() => setStep("block")}><ProhibitIcon size={16} aria-hidden="true" />Block this person</button>
    </div>
  );
}
