import { imageGenerationError } from "@/lib/imageGenerationError";
import { useState, useRef, useEffect } from "react";
import PropTypes from "prop-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  updateMenuItem,
  generateAiImageOptions,
  applyGeneratedImage,
} from "@/services/menu-service";
import { baseURL } from "@/services";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { CaretRightIcon, CheckCircleIcon, ImageBrokenIcon, ImageIcon, MagnifyingGlassIcon, SpinnerGapIcon, XIcon } from "@phosphor-icons/react";
import MenuImageBatchPanel from "@/components/admin/MenuImageBatchPanel";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";

// ─── helpers ──────────────────────────────────────────────────────────────────

function validExternalImageUrl(value) {
  try { return ["http:", "https:"].includes(new URL(value.trim()).protocol); } catch { return false; }
}

function computeSrc(url) {
  if (!url) return null;
  if (["http://", "https://", "blob:"].some((p) => url.startsWith(p))) return url;
  return `${baseURL}${url}`;
}

/** One dish without a photo: add a photo, paste a link, or make one with AI. */
function ItemCard({ item, onSaved }) {
  const { activeLocationId } = useActiveLocation();
  const queryClient = useQueryClient();
  const fileInputRef = useRef(null);

  /* ── local state ── */
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState(null); // null | "upload" | "link" | "ai"
  const [savedLocally, setSavedLocally] = useState(false);

  // upload state
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [urlInput, setUrlInput] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  // AI state
  const [aiOptions, setAiOptions] = useState([]);
  const [selectedAiUrl, setSelectedAiUrl] = useState(null);
  const [additionalPrompt, setAdditionalPrompt] = useState("");
  const [aiError, setAiError] = useState(null);

  // ── save via file / url ──
  const saveMutation = useMutation({
    mutationFn: ({ itemId, payload }) => updateMenuItem(itemId, payload, activeLocationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
      toast.success(`Image saved for "${item.name}"`);
      setSavedLocally(true);
      onSaved(item.id);
      cleanupPreview();
    },
    onError: (err) => {
      toast.error(err?.response?.data?.message || "Failed to save image");
    },
  });

  // ── AI mutations ──
  const generateMutation = useMutation({
    mutationFn: ({ isRetry = false } = {}) =>
      generateAiImageOptions(
        item.id,
        1,
        additionalPrompt || null,
        isRetry ? aiOptions : [],
        activeLocationId
      ),
    onSuccess: (data) => {
      setAiOptions(data.imageUrls || []);
      setSelectedAiUrl(data.imageUrls?.[0] || null);
      setAiError(null);
    },
    onMutate: () => setAiError(null),
    onError: (err) => setAiError(imageGenerationError(err)),
  });
  const saveAiMutation = useMutation({
    mutationFn: async () => {
      if (!selectedAiUrl) throw new Error("No image selected");
      await updateMenuItem(item.id, { imageUrl: selectedAiUrl }, activeLocationId);
      const unselected = aiOptions.filter((u) => u !== selectedAiUrl);
      try {
        await applyGeneratedImage(item.id, selectedAiUrl, unselected, activeLocationId);
      } catch {
        // non-critical
      }
      return selectedAiUrl;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
      toast.success(`AI image saved for "${item.name}"`);
      setSavedLocally(true);
      onSaved(item.id);
    },
    onError: (err) => {
      toast.error(err?.response?.data?.message || "Failed to save AI image");
    },
  });

  // ── file helpers ──
  function cleanupPreview() {
    if (previewUrl?.startsWith("blob:")) {
      try { URL.revokeObjectURL(previewUrl); } catch { /* noop */ }
    }
    setPreviewUrl(null);
    setImageFile(null);
    setUrlInput("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function pickFile(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select a valid image file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be 5 MB or smaller.");
      return;
    }
    if (previewUrl?.startsWith("blob:")) {
      try { URL.revokeObjectURL(previewUrl); } catch { /* noop */ }
    }
    const url = URL.createObjectURL(file);
    setImageFile(file);
    setPreviewUrl(url);
    setUrlInput("");
  }

  function handleFileInputChange(e) {
    pickFile(e.target.files?.[0]);
  }

  // drag-and-drop
  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    pickFile(e.dataTransfer.files?.[0]);
  };

  useEffect(() => () => {
    if (previewUrl?.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  function handleSaveUpload() {
    if (imageFile) {
      const fd = new FormData();
      // Image-only patch: do not resend stale product attributes or trigger activation validation.
      fd.append("image", imageFile);
      saveMutation.mutate({ itemId: item.id, payload: fd });
    } else if (urlInput.trim()) {
      if (!validExternalImageUrl(urlInput)) { toast.error("Enter a valid HTTP or HTTPS image URL."); return; }
      saveMutation.mutate({ itemId: item.id, payload: { imageUrl: urlInput.trim() } });
    }
  }

  function handleModeSwitch(next) {
    if (next === mode || isSaving || generateMutation.isPending) return;
    setMode(next);
    cleanupPreview();
    setAiOptions([]);
    setSelectedAiUrl(null);
    setAiError(null);
  }

  const isSaving = saveMutation.isPending || saveAiMutation.isPending;
  const canSaveUpload = !!imageFile || validExternalImageUrl(urlInput);
  const canSaveAi = !!selectedAiUrl;

  if (savedLocally) return <li className="kh-row"><CheckCircleIcon weight="fill" style={{ color: "var(--kh-good)", width: 24, height: 24 }} /><span className="kh-main"><span className="kh-name">{item.name}</span><span className="kh-sub">Photo saved</span></span></li>;

  const busy = isSaving || generateMutation.isPending;
  return <li>
    <button type="button" className="kh-row as-wrap" aria-expanded={expanded} onClick={() => { setExpanded((v) => !v); if (!expanded && !mode) setMode("upload"); }}>
      <span className="kh-mark" aria-hidden="true"><ImageBrokenIcon /></span>
      <span className="kh-main"><span className="kh-name">{item.name}</span><span className="kh-sub">{item.category?.name ?? "No category"}{item.available ? "" : ", not on sale"}</span></span>
      <CaretRightIcon weight="bold" />
    </button>
    {expanded && <div className="as-panel">
      <div className="pf-seg" role="group" aria-label="How to add the photo">{[["upload", "My photo"], ["ai", "Make with AI"], ["link", "Link"]].map(([key, label]) => <button key={key} type="button" aria-pressed={mode === key} disabled={busy} onClick={() => handleModeSwitch(key)}>{label}</button>)}</div>

      {mode === "upload" && <>
        <div role="button" tabIndex={0} aria-label={previewUrl ? "Choose a different photo" : "Choose a photo"} className={`as-drop ${isDragging ? "as-over" : ""}`}
          onClick={() => fileInputRef.current?.click()} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInputRef.current?.click(); } }}
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }} onDragLeave={() => setIsDragging(false)} onDrop={handleDrop}>
          {previewUrl ? <img src={computeSrc(previewUrl)} alt="Your photo" className="as-shot" /> : <><ImageIcon /><span>Take or choose a photo<small style={{ display: "block" }}>Up to 5 MB</small></span></>}
        </div>
        <input ref={fileInputRef} type="file" accept="image/*" className="kh-sr" tabIndex={-1} aria-label="Photo file" onChange={handleFileInputChange} />
      </>}

      {mode === "link" && <>
        <label className="kh-field">Link to the photo<input type="url" inputMode="url" placeholder="https://" value={urlInput} onChange={(e) => setUrlInput(e.target.value)} /></label>
        {validExternalImageUrl(urlInput) && <img key={urlInput.trim()} src={computeSrc(urlInput.trim())} alt="From the link" className="as-shot" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
      </>}

      {mode === "ai" && <>
        {aiOptions.map((url, i) => <button key={url} type="button" className="as-pick" aria-pressed={selectedAiUrl === url} aria-label={`AI photo ${i + 1}`} onClick={() => setSelectedAiUrl(url)}><img src={computeSrc(url)} alt={`${item.name}, made with AI`} className="as-shot" /></button>)}
        <label className="kh-field">Anything special? (optional)<textarea rows={2} disabled={generateMutation.isPending} placeholder="On a banana leaf, with chutney" value={additionalPrompt} onChange={(e) => setAdditionalPrompt(e.target.value)} /></label>
        {aiError && <p className="kh-error" role="alert">{aiError}</p>}
        <button type="button" className={`kh-btn ${aiOptions.length ? "" : "kh-go"}`} disabled={busy} onClick={() => generateMutation.mutate({ isRetry: aiOptions.length > 0 })}>{generateMutation.isPending ? <><SpinnerGapIcon className="animate-spin" />Making the photo…</> : aiOptions.length ? "Try again" : "Make a photo"}</button>
      </>}

      {(mode === "ai" ? canSaveAi : canSaveUpload) && <button type="button" className="kh-btn kh-go" disabled={busy} onClick={() => (mode === "ai" ? saveAiMutation.mutate() : handleSaveUpload())}>{isSaving ? "Saving…" : "Use this photo"}</button>}
    </div>}
  </li>;
}

ItemCard.propTypes = { item: PropTypes.object.isRequired, onSaved: PropTypes.func.isRequired };

/** Dishes without a photo, as a page or over the menu. `brokenImageIds` are dishes whose photo no longer loads. */
export default function MissingImagesSheet({ open, onOpenChange, items = [], brokenImageIds, asPage = false }) {
  if (asPage) return <Workspace items={items} brokenImageIds={brokenImageIds} />;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="kh kh-sheet pf sm:max-w-lg">
      <header className="iv-head"><DialogTitle className="kh-title">Dish photos</DialogTitle></header>
      <div className="pf-body" style={{ display: "grid", gap: 20, alignContent: "start", paddingBlock: 18 }}><Workspace items={items} brokenImageIds={brokenImageIds} /></div>
    </DialogContent>
  </Dialog>;
}
MissingImagesSheet.propTypes = { open: PropTypes.bool, onOpenChange: PropTypes.func, items: PropTypes.array, brokenImageIds: PropTypes.instanceOf(Set), asPage: PropTypes.bool };

function Workspace({ items, brokenImageIds }) {
  const { activeLocationId } = useActiveLocation();
  const [search, setSearch] = useState("");
  const [savedIds, setSavedIds] = useState(new Set());
  const missingItems = items.filter((i) => !i.imageUrl || brokenImageIds?.has(i.id));
  const remaining = missingItems.filter((i) => !savedIds.has(i.id));
  const words = search.trim().toLowerCase();
  const displayed = remaining.filter((i) => [i.name, i.category?.name].some((value) => value?.toLowerCase().includes(words)));

  return <>
    <MenuImageBatchPanel key={activeLocationId} locationId={activeLocationId} missing={remaining} />
    <section>
      <h2 className="kh-h">{remaining.length ? `${remaining.length} ${remaining.length === 1 ? "dish has" : "dishes have"} no photo` : "Every dish has a photo"}</h2>
      {savedIds.size > 0 && <p className="kh-ok"><CheckCircleIcon weight="fill" />{savedIds.size} added just now</p>}
      {remaining.length > 0 && <div className="kh-search"><MagnifyingGlassIcon /><input type="text" aria-label="Search dishes or categories" placeholder="Dish or category" value={search} onChange={(e) => setSearch(e.target.value)} />{search && <button type="button" aria-label="Clear search" onClick={() => setSearch("")}><XIcon /></button>}</div>}
      {remaining.length > 0 && !displayed.length && <p className="kh-empty">No dish or category has that name.</p>}
      {displayed.length > 0 && <ul className="as-cards" style={{ marginTop: 12 }}>{displayed.map((item) => <ItemCard key={item.id} item={item} onSaved={(id) => setSavedIds((prev) => new Set([...prev, id]))} />)}</ul>}
    </section>
  </>;
}
Workspace.propTypes = { items: PropTypes.array.isRequired, brokenImageIds: PropTypes.instanceOf(Set) };
