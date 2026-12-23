import { useState } from "react";
import PropTypes from "prop-types";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { CaretRightIcon, ImageIcon, PlusIcon, SparkleIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { getCatalogProducts } from "@/services/mrp-product-service";
import { createMrpProductCategory, getMrpProductCategories, removeCategoryImage, setMrpProductCategoryVideo, renameMrpProductCategory, deleteMrpProductCategory, uploadCategoryImage, getCategoryImageSources, reuseCategoryImage, generateCategoryImage, applyGeneratedCategoryImage } from "@/services/category-service";
import { CATEGORY_VIDEOS, getCategoryVideoSrc, validateCategoryVideo } from "@/lib/categoryVideos";
import MotionArtworkStudio from "@/components/admin/MotionArtworkStudio";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/mrp-category-artwork.css";
import "@/styles/admin-screens.css";

function mrpError(error, fallback) {
  const status = error?.response?.status;
  if (status === 401) return "Please sign in again.";
  if (status === 403) return "You do not have permission for this location.";
  if (status === 409) return "Category changed. Refresh and try again.";
  if (status === 429) return "Image generation limit reached. Try later.";
  return fallback;
}
/** MRP categories: a list, and one sheet per category for its picture, motion artwork, name and removal. */
export default function ProductCategoryImages({ locationId }) {
  const [openId, setOpenId] = useState(null), [deleting, setDeleting] = useState(false), [adding, setAdding] = useState(false);
  const queryClient = useQueryClient();
  const categoriesQuery = useQuery({
    queryKey: ["mrp-product-category-options", locationId],
    queryFn: () => getMrpProductCategories(locationId),
    enabled: Boolean(locationId),
  });
  const [busyName, setBusyName] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [renameDraft, setRenameDraft] = useState(null);
  const [reuse, setReuse] = useState(null);
  const [studio, setStudio] = useState(null);
  const [hint, setHint] = useState("");
  const [preview, setPreview] = useState(null);
  const [generationError, setGenerationError] = useState("");
  const refreshCategories = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["mrp-product-category-options", locationId] }),
      queryClient.invalidateQueries({ queryKey: ["home-product-category-images"] }),
      queryClient.invalidateQueries({ queryKey: ["home-mrp-products"] }),
      queryClient.invalidateQueries({ queryKey: ["public-mrp-products"] }),
    ]);
  };
  const generate = async (name) => {
    setBusyName(name);
    setGenerationError("");
    try {
      let category = categoryByName.get(name.trim().toLowerCase());
      if (!category) category = await createMrpProductCategory({ name }, locationId);
      const result = await generateCategoryImage(category.id, locationId, hint.trim());
      if (!result?.imageUrl) throw new Error("No image returned");
      setPreview({ id: category.id, name, url: result.imageUrl });
      await refreshCategories();
    } catch (error) {
      setGenerationError(mrpError(error, "Could not generate artwork. Please try again."));
    } finally { setBusyName(""); }
  };
  const publish = async () => {
    if (!preview) return;
    setBusyName(preview.name);
    setGenerationError("");
    try {
      await applyGeneratedCategoryImage(preview.id, locationId, preview.url);
      await refreshCategories();
      toast.success("Category artwork published");
      setPreview(null);
      setStudio(null);
    } catch (error) {
      setGenerationError(mrpError(error, "Could not publish artwork. Please try again."));
    } finally { setBusyName(""); }
  };
  const sourcesQuery = useQuery({
    queryKey: ["mrp-category-image-sources", locationId, reuse?.id],
    queryFn: () => getCategoryImageSources(reuse.id, locationId),
    enabled: Boolean(reuse?.id && locationId),
  });
  const imageSources = sourcesQuery.data || [];
  const categories = categoriesQuery.data || [];
  const categoryByName = new Map(categories.map((category) => [category.name.trim().toLowerCase(), category]));
  const usageQueries = useQueries({
    queries: categories.map((category) => ({
      queryKey: ["mrp-products", "category-usage", locationId, category.name],
      queryFn: () => getCatalogProducts(locationId, true, { category: category.name, size: 1 }).then((page) => page.totalElements),
      enabled: Boolean(locationId),
    })),
  });
  const usageByName = new Map(categories.map((category, index) => [category.name.trim().toLowerCase(), usageQueries[index]]));

  const addCategory = async () => {
    const name = newCategoryName.trim();
    if (!name) return;
    if (categoryByName.has(name.toLowerCase())) {
      toast.error("That category already exists");
      return;
    }
    setBusyName(name);
    try {
      await createMrpProductCategory({ name }, locationId);
      await refreshCategories();
      setNewCategoryName("");
      setAdding(false);
      toast.success(`${name} added`);
    } catch (error) {
      toast.error(mrpError(error, "Unable to add category"));
    } finally {
      setBusyName("");
    }
  };

  const saveRename = async (name) => {
    const nextName = renameDraft?.value.trim() || "";
    if (!nextName || nextName === name) {
      setRenameDraft(null);
      return;
    }
    setBusyName(name);
    try {
      let category = categoryByName.get(name.trim().toLowerCase());
      if (!category) category = await createMrpProductCategory({ name }, locationId);
      await renameMrpProductCategory(category.id, nextName, locationId);
      await refreshCategories();
      await queryClient.invalidateQueries({ queryKey: ["mrp-products"] });
      setRenameDraft(null);
      setReuse(null);
      toast.success(`Renamed to ${nextName}`);
    } catch (error) {
      toast.error(mrpError(error, "Unable to rename category"));
    } finally {
      setBusyName("");
    }
  };

  const saveImage = async (name, file) => {
    if (!file) return;
    setBusyName(name);
    try {
      let category = categoryByName.get(name.trim().toLowerCase());
      if (!category) category = await createMrpProductCategory({ name }, locationId);
      await uploadCategoryImage(category.id, file, locationId);
      await refreshCategories();
      toast.success(`${name} image saved`);
    } catch (error) {
      toast.error(mrpError(error, "Unable to save category image"));
    } finally {
      setBusyName("");
    }
  };

  const removeImage = async (name) => {
    const category = categoryByName.get(name.trim().toLowerCase());
    if (!category) return;
    setBusyName(name);
    try {
      await removeCategoryImage(category.id, locationId);
      await refreshCategories();
      toast.success(`${name} image removed`);
    } catch (error) {
      toast.error(mrpError(error, "Unable to remove category image"));
    } finally {
      setBusyName("");
    }
  };

  const deleteEmptyCategory = async (name) => {
    const category = categoryByName.get(name.trim().toLowerCase());
    if (!category) return;
    setBusyName(name);
    try {
      await deleteMrpProductCategory(category.id, locationId);
      setOpenId(null);
      await refreshCategories();
      toast.success(`${name} deleted`);
    } catch (error) {
      toast.error(mrpError(error, "Unable to delete category"));
    } finally {
      setBusyName("");
    }
  };

  const saveVideo = async (name, videoKey) => {
    const category = categoryByName.get(name.trim().toLowerCase());
    if (!category) return;
    if (videoKey) {
      const check = await validateCategoryVideo(getCategoryVideoSrc(videoKey));
      if (!check.ok) {
        toast.error(`${videoKey}: ${check.message}`);
        return;
      }
    }
    setBusyName(name);
    try {
      await setMrpProductCategoryVideo(category.id, videoKey || null, locationId);
      await refreshCategories();
      toast.success(videoKey ? `${name} video set` : `${name} video removed`);
    } catch (error) {
      toast.error(mrpError(error, "Unable to save category video"));
    } finally {
      setBusyName("");
    }
  };

  const openReuse = async (name) => {
    if (reuse?.name === name) {
      setReuse(null);
      return;
    }
    try {
      let category = categoryByName.get(name.trim().toLowerCase());
      if (!category) {
        category = await createMrpProductCategory({ name }, locationId);
        await refreshCategories();
      }
      setReuse({ id: category.id, name });
    } catch (error) {
      toast.error(mrpError(error, "Unable to open image sources"));
    }
  };

  const reuseFrom = async (sourceCategoryId) => {
    if (!reuse) return;
    setBusyName(reuse.name);
    try {
      await reuseCategoryImage(reuse.id, locationId, sourceCategoryId);
      await refreshCategories();
      toast.success(`${reuse.name} image reused`);
      setReuse(null);
    } catch (error) {
      toast.error(mrpError(error, "Unable to reuse category image"));
    } finally {
      setBusyName("");
    }
  };

  const usage = (category) => usageByName.get(category.name.trim().toLowerCase())?.data;
  const products = (category) => { const n = usage(category); return n == null ? "" : n === 0 ? "No products" : `${n} ${n === 1 ? "product" : "products"}`; };
  const sorted = [...categories].sort((a, b) => a.name.localeCompare(b.name));
  const category = categories.find((entry) => entry.id === openId);
  const name = category?.name, busy = Boolean(busyName);
  const show = (id) => { setOpenId(id); setDeleting(false); setRenameDraft(null); setReuse(null); setStudio(null); setPreview(null); setHint(""); setGenerationError(""); };

  return <>
    <div className="kh-dock" style={{ gridTemplateColumns: "1fr" }}><button type="button" className="kh-scan" onClick={() => setAdding(true)}><PlusIcon weight="bold" />Add category</button></div>
    <section>
      {categoriesQuery.isLoading && <p className="kh-empty" role="status">Loading…</p>}
      {categoriesQuery.isError && <p className="kh-empty" role="alert"><b>Categories couldn't be loaded</b><button type="button" className="kh-link" onClick={() => categoriesQuery.refetch()}>Try again</button></p>}
      {categoriesQuery.isSuccess && !sorted.length && <p className="kh-empty"><b>No categories yet</b>Add one, such as Biscuits or Cold drinks.</p>}
      {sorted.length > 0 && <ul className="as-cards">{sorted.map((entry) => <li key={entry.id} data-testid={`mrp-category-${entry.id}`}><button type="button" className="kh-row as-wrap" onClick={() => show(entry.id)}>
        {entry.imageUrl ? <img src={entry.imageUrl} alt="" className="as-thumb" /> : <span className="kh-mark" style={{ width: 44, height: 44 }} aria-hidden="true"><ImageIcon /></span>}
        <span className="kh-main"><span className="kh-name">{entry.name}</span><span className="kh-sub">{products(entry)}</span></span>
        {!entry.imageUrl && <span className="as-tag as-warn">No picture</span>}<CaretRightIcon weight="bold" />
      </button></li>)}</ul>}
      {sorted.length > 0 && <p className="kh-note" style={{ marginTop: 12 }}>Customers see these pictures under Snacks &amp; More.</p>}
    </section>

    {adding && <Dialog open onOpenChange={(o) => { if (!o) setAdding(false); }}><DialogContent className="kh kh-sheet sm:max-w-md"><DialogTitle className="kh-title">Add category</DialogTitle>
      <form style={{ display: "grid", gap: 14 }} onSubmit={(event) => { event.preventDefault(); addCategory(); }}>
        <label className="kh-field">Name<input autoFocus maxLength={100} placeholder="Ice creams" value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} /></label>
        <button type="submit" className="kh-btn kh-go" disabled={!newCategoryName.trim() || busy}>{busy ? "Adding…" : "Add category"}</button>
      </form></DialogContent></Dialog>}

    {category && <Dialog open onOpenChange={(o) => { if (!o && !busy) show(null); }}><DialogContent className="kh kh-sheet sm:max-w-md">
      <div><DialogTitle className="kh-title">{name}</DialogTitle><p className="kh-note">{products(category)}</p></div>

      <section className="as-card" style={{ display: "grid", gap: 14 }}>
        {preview?.name === name ? <div className="as-pair">
          <figure><figcaption>Now</figcaption>{category.imageUrl ? <img className="as-shot" src={category.imageUrl} alt="Current" /> : <div className="as-none">None</div>}</figure>
          <figure><figcaption>New</figcaption><img className="as-shot" src={preview.url} alt="Made with AI" /></figure>
        </div> : category.imageUrl ? <img className="as-shot" src={category.imageUrl} alt={`${name} picture`} /> : <p className="kh-empty" style={{ margin: 0 }}><b>No picture yet</b>Customers see a plain tile until you add one.</p>}

        {studio === name && <label className="kh-field">Anything special? (optional)<textarea rows={2} value={hint} maxLength={300} disabled={busy} onChange={(event) => setHint(event.target.value)} placeholder="Coral background, bright studio light" /></label>}
        {generationError && <p role="alert" className="kh-error">{generationError}</p>}
        {studio === name ? <div className="iv-duo">
          {preview?.name === name && <button type="button" className="kh-btn kh-go iv-all" disabled={busy} onClick={publish}>Use this picture</button>}
          <button type="button" className={`kh-btn ${preview ? "" : "kh-go iv-all"}`} disabled={busy} onClick={() => generate(name)}>{busy ? "Working…" : preview ? "Try again" : "Make the picture"}</button>
          <button type="button" className={`kh-btn ${preview ? "" : "iv-all"}`} disabled={busy} onClick={() => { setStudio(null); setPreview(null); setGenerationError(""); }}>Cancel</button>
        </div> : <div className="iv-duo">
          <button type="button" className="kh-btn kh-go iv-all" disabled={busy} onClick={() => { setStudio(name); setReuse(null); }}><SparkleIcon weight="fill" />{category.imageUrl ? "Make a new one with AI" : "Make a picture with AI"}</button>
          <label className="kh-btn" aria-disabled={busy || undefined}>{busy ? "Saving…" : "Use my photo"}<input type="file" accept="image/jpeg,image/png,image/webp" className="kh-sr" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; saveImage(name, file); }} /></label>
          <button type="button" className="kh-btn" disabled={busy} aria-expanded={reuse?.name === name} onClick={() => openReuse(name)}>Another location</button>
          {category.imageUrl && <button type="button" className="kh-btn kh-danger iv-all" disabled={busy} onClick={() => removeImage(name)}>Remove picture</button>}
        </div>}
        {reuse?.name === name && <div>
          {sourcesQuery.isLoading ? <p className="kh-note" role="status">Looking for pictures…</p>
            : imageSources.length === 0 ? <p className="kh-note">No other location has a picture for a category called {name}.</p>
            : imageSources.map((source) => <div key={source.categoryId} className="as-same"><img src={source.imageUrl} alt="" className="as-thumb" /><span className="kh-main"><span className="kh-name">{source.locationName}</span></span><button type="button" className="kh-btn" disabled={busy} onClick={() => reuseFrom(source.categoryId)}>Use this</button></div>)}
        </div>}
      </section>

      <section className="as-card" style={{ display: "grid", gap: 12 }}>
        <div><h3 className="kh-h">Moving picture</h3><p className="kh-note">{category.motionArtwork ? "Customers see this animation instead of the still picture." : "An animated version of the picture, made with AI."}</p></div>
        <div className="mrp-category-artwork"><MotionArtworkStudio category={category} locationId={locationId} disabled={busy} onChanged={refreshCategories} /></div>
        {CATEGORY_VIDEOS.length > 0 && <label className="kh-field">Or play a short video<select value={category.videoKey || ""} disabled={busy} onChange={(event) => saveVideo(name, event.target.value)}><option value="">No video</option>{CATEGORY_VIDEOS.map((video) => <option key={video.key}>{video.key}</option>)}</select></label>}
      </section>

      <section className="as-card">
        {renameDraft?.from === name ? <form style={{ display: "grid", gap: 12 }} onSubmit={(event) => { event.preventDefault(); saveRename(name); }}>
          <label className="kh-field">Name<input autoFocus maxLength={100} value={renameDraft.value} onChange={(event) => setRenameDraft({ from: name, value: event.target.value })} /></label>
          <div className="iv-duo"><button type="button" className="kh-btn" onClick={() => setRenameDraft(null)}>Cancel</button><button type="submit" className="kh-btn kh-go" disabled={busy || !renameDraft.value.trim()}>Save name</button></div>
        </form> : deleting ? <><b>Delete {name}?</b><p className="kh-note">It has no products. This can't be undone.</p><div className="iv-duo" style={{ marginTop: 12 }}><button type="button" className="kh-btn" onClick={() => setDeleting(false)}>Keep it</button><button type="button" className="kh-btn kh-go" disabled={busy} onClick={() => deleteEmptyCategory(name)}>Delete</button></div></>
        : <div className="as-links" style={{ margin: "-8px 0" }}>
          <button type="button" disabled={busy} onClick={() => setRenameDraft({ from: name, value: name })}>Rename<CaretRightIcon weight="bold" /></button>
          {usage(category) === 0 && <button type="button" className="kh-danger" disabled={busy} onClick={() => setDeleting(true)}>Delete category<CaretRightIcon weight="bold" /></button>}
        </div>}
      </section>
    </DialogContent></Dialog>}
  </>;
}
ProductCategoryImages.propTypes = { locationId: PropTypes.string.isRequired };
