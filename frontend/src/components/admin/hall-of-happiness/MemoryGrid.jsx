import React from "react";
import { CameraIcon } from "@phosphor-icons/react";
import { MemoryCard } from "./MemoryCard";
import { Skeleton } from "@/components/ui/skeleton";

export function MemoryGrid({ submissions, isLoading, onSelectSubmission, filtered, onClear, onAdd, onPublish, actionPending }) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="aspect-[4/5] rounded-2xl" />
        ))}
      </div>
    );
  }

  if (!submissions || submissions.length === 0) {
    return (
      <div className="col-span-full rounded-xl border border-dashed border-[var(--cc-border)] p-5 text-center">
        <CameraIcon className="mx-auto mb-2 size-7 text-muted-foreground"/>
        <p className="font-semibold text-[var(--cc-text)] mb-1">{filtered?"No matching memories":"No memories yet"}</p>
        <p className="text-xs text-muted-foreground">{filtered?"Try a different search or clear the filters.":"Add a photo to celebrate your Bro & Bro moments."}</p>
        <button type="button" onClick={filtered?onClear:onAdd} className="hoh-primary mt-3 rounded-lg px-4 py-2 text-xs font-semibold text-white">{filtered?"Clear filters":"Add memory"}</button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
      {submissions.map((submission) => {
        const photo = submission.photos[0];
        const publishable = submission.photos.length === 1 && photo.status === "APPROVED" && photo.consentStatus === "GRANTED";
        return <article key={submission.key} className="min-w-0 overflow-hidden rounded-xl border border-[var(--cc-border)] bg-white">
          <MemoryCard submission={submission} onClick={() => onSelectSubmission(submission)} />
          <div className="flex gap-1 p-2">
            <button type="button" onClick={() => onSelectSubmission(submission)} className="min-h-9 flex-1 rounded-lg border border-[var(--cc-border)] px-1 text-xs font-semibold">Manage</button>
            {publishable && <button type="button" disabled={actionPending} onClick={() => onPublish(photo)} className="hoh-primary min-h-9 flex-1 rounded-lg px-1 text-xs font-semibold disabled:opacity-50">Publish</button>}
          </div>
        </article>;
      })}
    </div>
  );
}
