import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircleIcon,
  ClockIcon,
  CloudArrowUpIcon,
  HeartIcon,
  ImageIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { myHallOrderPhotosOptions } from "@/query/options/my-hall-order-photos";
import {
  getHallOfHappinessEligibility,
  markHallInvitation,
  withdrawHallPhoto,
} from "@/services/hall-of-happiness-service";
import ShareParty from "@/components/wall/ShareParty";
import { toast } from "sonner";

const MAX_PHOTOS = 5;
const STATUS_LABELS = {
  CUSTOMER_UPLOAD: "Uploaded",
  PENDING_REVIEW: "Pending Review",
  PENDING: "Pending Review",
  APPROVED: "Pending Review",
  PUBLISHED: "Published",
  REJECTED: "Rejected",
  UNPUBLISHED: "Pending Review",
  WITHDRAWN: "Withdrawn",
  REMOVED: "Removed",
};

function statusIcon(status) {
  if (status === "PUBLISHED") return <CheckCircleIcon className="text-emerald-600" />;
  if (status === "REJECTED" || status === "REMOVED" || status === "WITHDRAWN") return <XCircleIcon className="text-red-500" />;
  if (status === "APPROVED" || status === "UNPUBLISHED") return <CheckCircleIcon className="text-blue-600" />;
  return <ClockIcon className="text-amber-600" />;
}

function SubmittedPhotoThumbnail({ photo }) {
  const [failed, setFailed] = useState(false);
  if (!photo.thumbnailUrl || photo.status === "REMOVED" || photo.status === "WITHDRAWN" || failed) {
    return (
      <div className="flex h-9 w-12 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground">
        <ImageIcon size={16} />
      </div>
    );
  }
  return (
    <img
      src={photo.thumbnailUrl}
      alt=""
      className="h-9 w-12 shrink-0 rounded object-cover"
      onError={() => setFailed(true)}
    />
  );
}

export default function CustomerHallPhotoUpload({ order, hidden = false, open: controlledOpen, onOpenChange }) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const queryClient = useQueryClient();
  const eligibilityQuery = useQuery({
    queryKey: ["hall-of-happiness", "eligibility", order.id],
    queryFn: () => getHallOfHappinessEligibility(order.id),
    enabled: order.status === "COMPLETED",
    staleTime: 60_000,
  });
  const photosQuery = useQuery(myHallOrderPhotosOptions(order.id, order.status === "COMPLETED"));
  const submittedPhotos = photosQuery.data || [];
  const photoCount = submittedPhotos.length;

  const invitation = useMutation({
    mutationFn: (action) => markHallInvitation(order.id, action),
    onSuccess: (data) => {
      queryClient.setQueryData(["hall-of-happiness", "eligibility", order.id], data);
    },
    onError: () => toast.error("Unable to update the invitation right now."),
  });

  const withdraw = useMutation({
    mutationFn: (photoId) => withdrawHallPhoto(photoId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["hall-of-happiness", "order", order.id] });
      queryClient.invalidateQueries({ queryKey: ["hall-of-happiness"] });
      toast.success("Photo withdrawn from review.");
    },
    onError: (error) => {
      toast.error(error?.response?.data?.message || "Unable to withdraw this photo.");
    },
  });

  if (order.status !== "COMPLETED") return null;
  if (eligibilityQuery.isLoading) return null;
  if (!eligibilityQuery.data?.eligible && submittedPhotos.length === 0) return null;
  const showInvitation =
    !hidden &&
    Boolean(eligibilityQuery.data?.eligible) &&
    !eligibilityQuery.data?.invitationDismissed &&
    !eligibilityQuery.data?.invitationAccepted &&
    !eligibilityQuery.data?.invitationSeen;

  return (
    <div className={hidden ? "hidden" : "col-span-2 w-full min-w-0 rounded-lg border border-rose-200 bg-rose-50/50 p-3"}>
      <Dialog
        open={showInvitation}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !invitation.isPending) invitation.mutate("dismissed");
        }}
      >
        <DialogContent
          className="w-[calc(100vw-32px)] max-w-md rounded-2xl p-5 sm:p-6"
          onOpenAutoFocus={() => {
            invitation.mutate("seen");
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <HeartIcon className="text-rose-500" weight="fill" />
              Make your celebration a memory
            </DialogTitle>
            <DialogDescription>
              Share your party photos on the Wall of Happiness, by Bro &amp; Bro.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="ghost"
              onClick={() => invitation.mutate("dismissed")}
              disabled={invitation.isPending}
            >
              Maybe Later
            </Button>
            <Button
              onClick={() => {
                invitation.mutate("accepted");
                setOpen(true);
              }}
              disabled={invitation.isPending}
            >
              Get on the wall
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <HeartIcon size={20} weight="duotone" className="text-rose-500" />
          <div>
            <p className="text-sm font-semibold">Wall of Happiness</p>
            <p className="text-xs text-muted-foreground">Share memories from this event.</p>
          </div>
        </div>
        {eligibilityQuery.data?.eligible && (
          <Button size="sm" onClick={() => setOpen(true)}>
            <CloudArrowUpIcon /> Get on the wall
          </Button>
        )}
      </div>

      <p className="mt-2 text-xs text-muted-foreground">{photoCount} of {MAX_PHOTOS} photos submitted</p>

      {submittedPhotos.length > 0 && (
        <div className="mt-3 space-y-2 border-t border-rose-200 pt-3">
          <p className="text-xs font-semibold text-secondary-foreground">Your submitted photos</p>
          {submittedPhotos.map((photo) => (
            <div key={photo.id} className="flex items-center gap-2 rounded-lg bg-white/70 p-2 text-xs">
              <SubmittedPhotoThumbnail photo={photo} />
              {statusIcon(photo.status)}
              <span className="font-medium">{STATUS_LABELS[photo.status] || photo.status}</span>
              {photo.caption && <span className="truncate text-muted-foreground">· {photo.caption}</span>}
              {photo.status !== "PUBLISHED" && photo.status !== "REMOVED" && photo.status !== "WITHDRAWN" && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="ml-auto h-7 px-2 text-xs text-destructive"
                  disabled={withdraw.isPending}
                  onClick={() => {
                    if (window.confirm("Remove this photo from review?\n\nThis photo will no longer be considered for the Wall of Happiness.")) {
                      withdraw.mutate(photo.id);
                    }
                  }}
                >
                  Withdraw
                </Button>
              )}
            </div>
          ))}
          {submittedPhotos.some((photo) => photo.status === "PENDING_REVIEW" || photo.status === "CUSTOMER_UPLOAD") && (
            <p className="text-xs text-muted-foreground">
              Your photos are submitted for review. You can withdraw them at any time before they are published.
            </p>
          )}
        </div>
      )}
      {submittedPhotos.length === 0 && (
        <p className="mt-3 text-xs text-muted-foreground">You can share up to 5 photos from your event.</p>
      )}

      <ShareParty order={order} open={open} onOpenChange={setOpen} />
    </div>
  );
}
