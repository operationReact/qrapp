import FastImage from "@/components/shared/FastImage";
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { CameraIcon, ImageIcon, PackageIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { importMrpPhoto } from "@/lib/mrpPhotoImport";
import { baseURL } from "@/services";

export const PHOTO_TYPES = "image/jpeg,image/png,image/webp";
export const productImage = product => (!product?.imageUrl ? null : product.imageUrl.startsWith("http") ? product.imageUrl : `${baseURL}${product.imageUrl}`);

export function ProductThumb({ product }) {
  const src = productImage(product);
  return src ? <FastImage sizes="64px" src={src} alt="" loading="lazy" className="as-thumb as-pack" /> : <span className="as-thumb kh-mark" aria-hidden="true"><PackageIcon /></span>;
}
ProductThumb.propTypes = { product: PropTypes.object.isRequired };

/** A button that opens the camera or the file picker. */
export function PhotoButton({ children, camera, disabled, onPick, className = "" }) {
  return <label className={`kh-btn ${className}`} aria-disabled={disabled || undefined}>{children}
    <input type="file" accept={PHOTO_TYPES} capture={camera ? "environment" : undefined} className="kh-sr" disabled={disabled} onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onPick(file); }} /></label>;
}
PhotoButton.propTypes = { children: PropTypes.node, camera: PropTypes.bool, disabled: PropTypes.bool, onPick: PropTypes.func.isRequired, className: PropTypes.string };

/** Picks a new pack photo from the camera, a file or a link. `current` is the photo already saved. */
export function ProductPhoto({ current, file, onChange, onBusy }) {
  const request = useRef(null);
  const [preview, setPreview] = useState(null), [link, setLink] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => () => { request.current?.abort(); onBusy(false); }, [onBusy]);
  const choose = next => { onChange(next); setPreview(next ? URL.createObjectURL(next) : null); setLink(null); };
  async function fromLink() {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); onBusy(true);
    try {
      const imported = await importMrpPhoto(link, controller.signal);
      if (!controller.signal.aborted) choose(imported);
    } catch (error) {
      if (!controller.signal.aborted) toast.error(error instanceof TypeError ? "That link can't be used. Save the photo and choose it from your phone." : error.message);
    } finally {
      if (!controller.signal.aborted) { setBusy(false); onBusy(false); }
    }
  }
  const src = preview || current;
  return <>
    <div className="as-photo">
      {src ? <FastImage sizes="64px" src={src} alt="Pack" className="as-thumb as-pack" /> : <div className="as-none"><ImageIcon /></div>}
      <div>
        <PhotoButton camera disabled={busy} onPick={choose}><CameraIcon />Camera</PhotoButton>
        <PhotoButton disabled={busy} onPick={choose}><ImageIcon />Gallery</PhotoButton>
        {file ? <button type="button" className="kh-btn" onClick={() => choose(null)}>Undo</button> : <button type="button" className="kh-btn" disabled={busy} aria-expanded={link !== null} onClick={() => setLink(link === null ? "" : null)}>Link</button>}
      </div>
    </div>
    {link !== null && <div className="pf-grid" style={{ gridTemplateColumns: "1fr auto", alignItems: "end", marginTop: 8 }}><label className="kh-field">Link to the photo<input type="url" inputMode="url" placeholder="https://" value={link} onChange={e => setLink(e.target.value)} /></label><button type="button" className="kh-btn" disabled={busy || !link.trim()} onClick={fromLink}>{busy ? "Getting…" : "Get it"}</button></div>}
  </>;
}
ProductPhoto.propTypes = { current: PropTypes.string, file: PropTypes.object, onChange: PropTypes.func.isRequired, onBusy: PropTypes.func.isRequired };
