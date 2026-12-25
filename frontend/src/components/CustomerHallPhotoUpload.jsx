import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  HeartIcon,
  ImageIcon,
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

const CHECKING = "We’re checking it", STATUS_LABELS = {
  CUSTOMER_UPLOAD: CHECKING, PENDING_REVIEW: CHECKING, PENDING: CHECKING, APPROVED: CHECKING,
  PUBLISHED: "On the wall", REJECTED: "Not used", UNPUBLISHED: "Not on the wall now", WITHDRAWN: "Taken back", REMOVED: "Taken down",
};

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
    <div className={hidden ? "hidden" : "cl-memories"}>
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
      {submittedPhotos.length > 0 && <><h3>On the Wall of Happiness</h3><ul>{submittedPhotos.map((photo) => (
        <li key={photo.id}><SubmittedPhotoThumbnail photo={photo} /><span>{STATUS_LABELS[photo.status] || photo.status}</span>
          {!["PUBLISHED", "REMOVED", "WITHDRAWN"].includes(photo.status) && <button type="button" disabled={withdraw.isPending} onClick={() => { if (window.confirm("Take this photo back?\n\nIt won’t be considered for the Wall of Happiness.")) withdraw.mutate(photo.id); }}>Take back</button>}</li>))}</ul></>}
      {eligibilityQuery.data?.eligible && <button type="button" className="cl-gold" onClick={() => setOpen(true)}><HeartIcon size={20} weight="fill" aria-hidden="true" />{submittedPhotos.length ? "Add more photos" : "Get on the wall"}</button>}

      <ShareParty order={order} open={open} onOpenChange={setOpen} />
    </div>
  );
}
