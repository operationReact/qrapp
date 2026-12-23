import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { useMutation } from "@tanstack/react-query";
import { SpinnerGapIcon, WarningIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { mrpError } from "@/lib/mrpProduct";
import { approveProductAiImage, discardProductAiImage, generateProductAiImage, regenerateProductAiImage } from "@/services/mrp-product-service";
import { PhotoButton } from "./ProductPhoto";

/** Turns a plain pack photo into a clean product picture. Customers see it only after it is approved. */
export function PackPhotoAi({ product, onChanged, onClose }) {
  const [source, setSource] = useState(null), [preview, setPreview] = useState(null), [session, setSession] = useState(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const choose = file => { setSource(file); setPreview(URL.createObjectURL(file)); setSession(null); work.reset(); };
  const work = useMutation({
    mutationFn: action => ({
      make: () => generateProductAiImage(product.id, source), again: () => regenerateProductAiImage(product.id, session.sessionId),
      approve: () => approveProductAiImage(product.id, session.sessionId), discard: () => discardProductAiImage(product.id, session.sessionId),
    })[action](),
    onSuccess: (result, action) => {
      if (action === "discard") { onClose(); return; }
      if (action === "approve") { toast.success("Customers now see this photo"); onChanged(); onClose(); return; }
      setSession(result);
    },
  });
  const made = session?.generatedUrl, making = work.isPending && ["make", "again"].includes(work.variables), failed = work.isError || (session?.error && !made);
  return <Dialog open onOpenChange={o => { if (!o && !work.isPending) onClose(); }}>
    <DialogContent className="kh kh-sheet mx mx-sheet sm:max-w-md">
      <div><DialogTitle className="kh-title">Improve the photo</DialogTitle><p className="kh-note">{product.name}</p></div>
      <section className="as-card" style={{ display: "grid", gap: 14 }}>
        {!preview ? <p className="kh-empty" style={{ margin: 0 }}><b>Start with a photo of the real pack</b>Good light, front side, nothing covering it.</p>
          : <div className="as-pair"><figure><figcaption>Yours</figcaption><img src={preview} alt="Your photo" className="as-shot as-pack" /></figure>
            <figure><figcaption>New</figcaption>{made && !making ? <img src={made} alt="Made with AI" className="as-shot as-pack" /> : <div className="as-none" role="status">{making ? <SpinnerGapIcon className="animate-spin" size={26} /> : "Not made yet"}</div>}</figure></div>}
        {made && !making && <p className="pf-caution" style={{ margin: 0 }}><WarningIcon weight="fill" />Compare them closely. AI can change the words, logo or price on the pack. Use it only if everything matches.</p>}
        {failed && !making && <p role="alert" className="kh-error">{work.isError ? mrpError(work.error, "The photo couldn't be made. Try again.") : "The photo couldn't be made. Try again."}</p>}
        {!made ? <div className="iv-duo">
          {source && <button type="button" className="kh-btn kh-go iv-all" disabled={work.isPending} onClick={() => work.mutate("make")}>{making ? "Making it…" : "Make the new photo"}</button>}
          <PhotoButton camera disabled={work.isPending} className={source ? "" : "kh-go"} onPick={choose}>Take photo</PhotoButton><PhotoButton disabled={work.isPending} onPick={choose}>Choose</PhotoButton>
        </div> : <div className="iv-duo">
          <button type="button" className="kh-btn kh-go iv-all" disabled={work.isPending} onClick={() => work.mutate("approve")}>Use this photo</button>
          <button type="button" className="kh-btn" disabled={work.isPending} onClick={() => work.mutate("again")}>Try again</button><button type="button" className="kh-btn kh-danger" disabled={work.isPending} onClick={() => work.mutate("discard")}>Throw away</button>
        </div>}
      </section>
      <p className="kh-note">Customers don't see it until you choose “Use this photo”.</p>
    </DialogContent>
  </Dialog>;
}
PackPhotoAi.propTypes = { product: PropTypes.object.isRequired, onChanged: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
