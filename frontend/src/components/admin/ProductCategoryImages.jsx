import { useState } from "react";
import "@/styles/mrp-category-artwork.css";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { SparkleIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { getCatalogProducts } from "@/services/mrp-product-service";
import { createMrpProductCategory, getMrpProductCategories, removeCategoryImage, setMrpProductCategoryVideo, renameMrpProductCategory, deleteMrpProductCategory, uploadCategoryImage, getCategoryImageSources, reuseCategoryImage, generateCategoryImage, applyGeneratedCategoryImage } from "@/services/category-service";
import { CATEGORY_VIDEOS, getCategoryVideoSrc, validateCategoryVideo } from "@/lib/categoryVideos";
import MotionArtworkStudio from "@/components/admin/MotionArtworkStudio";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const NO_VIDEO = "__none__";
function mrpError(error, fallback) {
  const status = error?.response?.status;
  if (status === 401) return "Please sign in again.";
  if (status === 403) return "You do not have permission for this location.";
  if (status === 409) return "Category changed. Refresh and try again.";
  if (status === 429) return "Image generation limit reached. Try later.";
  return fallback;
}
export default function ProductCategoryImages({ locationId, categoryNames = [] }) {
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
  const displayNames = Array.from(new Set([...categoryNames, ...categories.map((category) => category.name)])).sort((a, b) => a.localeCompare(b));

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
      toast.success(`${name} category added`);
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
    if (!window.confirm(`Delete the "${name}" category? It has no products attached.`)) return;
    setBusyName(name);
    try {
      await deleteMrpProductCategory(category.id, locationId);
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

  return (
      <section aria-labelledby="product-category-images-title" className="mrp-category-artwork rounded-2xl border border-stone-200 bg-white">
          <header className="flex items-start justify-between gap-3 border-b border-[#ece8e2] p-4">
            <div className="min-w-0">
              <h2 id="product-category-images-title" className="text-base font-bold text-[#242220]">MRP category artwork</h2>
              <p className="mt-1 text-xs leading-5 text-[#77736f]">Generate a unique AI image or a layered motion stage for each category, preview it, then publish it to Snacks & More.</p>
            </div>

          </header>
          <form onSubmit={(event) => { event.preventDefault(); addCategory(); }} className="flex gap-2 border-b border-[#ece8e2] p-3 sm:p-4">
            <input value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} placeholder="New category name" className="h-10 min-w-0 flex-1 rounded-lg border border-[#e5e2dd] px-3 text-sm outline-none focus:border-[#ff2438] focus:ring-2 focus:ring-[#ff2438]/10" />
            <button type="submit" disabled={!newCategoryName.trim() || Boolean(busyName)} className="mrp-artwork-primary">Add category</button>
          </form>
          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
            {categoriesQuery.isLoading ? <p role="status" className="p-6 text-center text-sm">Loading categories…</p> : categoriesQuery.isError ? <p role="alert" className="p-4 text-sm text-red-700">Unable to load categories. <button type="button" onClick={() => categoriesQuery.refetch()} className="underline">Retry</button></p> : displayNames.length === 0 ? <p className="p-6 text-center text-sm text-[#77736f]">No product categories found.</p> :
                <div className="grid gap-3 lg:grid-cols-2">
                  {displayNames.map((name) => {
                    const category = categoryByName.get(name.trim().toLowerCase());
                    const busy = Boolean(busyName);
                    return (
                        <div key={name} className="grid min-w-0 gap-2 rounded-xl border border-[#e9e6e1] p-2.5" data-testid={`mrp-category-${category?.id ?? name}`}>
                        <div className="flex min-w-0 items-start gap-3">
                          {category?.imageUrl ? <img src={category.imageUrl} alt="" className="size-20 shrink-0 rounded-xl border border-[#eeeae5] object-cover" /> : <div className="grid size-12 shrink-0 place-items-center rounded-lg bg-[#f8f7f4] text-[10px] text-[#99938c]">No image</div>}
                          <div className="flex min-w-0 flex-1 flex-col gap-2">
                            {renameDraft?.from !== name && (
                              <span className="truncate text-sm font-semibold text-[#393632]">{name}</span>
                            )}
                            <span className="text-xs text-stone-500">{category?.imageUrl ? "Artwork ready" : "No artwork"}{usageByName.get(name.trim().toLowerCase())?.data != null ? ` · ${usageByName.get(name.trim().toLowerCase()).data} products` : ""}</span>
                            <button type="button" disabled={busy} onClick={() => { setStudio(studio === name ? null : name); setHint(""); setPreview(null); setGenerationError(""); }} aria-expanded={studio === name} className="mrp-artwork-primary mrp-artwork-generate"><SparkleIcon size={18} aria-hidden="true"/> {studio === name ? "Close AI image studio" : category?.imageUrl ? "Generate new AI image" : "Generate AI image"}</button>
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              {renameDraft?.from !== name && (
                                <button type="button" disabled={busy} onClick={() => setRenameDraft({ from: name, value: name })} className="shrink-0 rounded-lg border border-[#e5e2dd] px-2.5 py-2 text-xs font-semibold text-[#514d48] disabled:opacity-50">Rename</button>
                              )}
                              <button type="button" disabled={busy} onClick={() => openReuse(name)} className="shrink-0 rounded-lg border border-[#ffd3cd] bg-[#fff7f5] px-2.5 py-2 text-xs font-semibold text-[#d92334] disabled:opacity-50">Reuse</button>
                              <label className={`shrink-0 cursor-pointer rounded-lg border border-[#e5e2dd] px-2.5 py-2 text-xs font-semibold text-[#514d48] hover:bg-[#f8f7f4] ${busy ? "pointer-events-none opacity-50" : ""}`}>
                                {busy ? "Saving…" : category?.imageUrl ? "Replace" : "Upload"}
                                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; saveImage(name, file); }} />
                              </label>
                              {category?.imageUrl && <button type="button" disabled={busy} onClick={() => removeImage(name)} className="shrink-0 px-1 text-xs font-semibold text-[#d92334] disabled:opacity-50">Remove</button>}
                              {category && usageByName.get(name.trim().toLowerCase())?.data === 0 && (
                                <button type="button" disabled={busy} onClick={() => deleteEmptyCategory(name)} className="shrink-0 rounded-lg border border-[#ffd3cd] px-2.5 py-2 text-xs font-semibold text-[#d92334] disabled:opacity-50">Delete</button>
                              )}
                            </div>
                          </div>
                        </div>
                        {studio === name && <div className="grid gap-3 rounded-xl border border-[#f0d9db] bg-[#fff8f5] p-3">
                          <div className="text-xs font-semibold text-[#9b1721]">AI image studio</div>
                          <label className="grid gap-1 text-xs font-semibold text-stone-700">Creative direction (optional)
                            <textarea value={hint} maxLength={300} disabled={busy} onChange={event => setHint(event.target.value)} placeholder="e.g. coral backdrop, crisp studio highlights" className="min-h-16 rounded-lg border border-stone-200 bg-white p-2 text-sm font-normal" />
                          </label>
                          <p className="mrp-artwork-tip">No prompt needed — the AI uses the category name and our retail artwork style.</p>
                          {preview?.name === name && <div className="grid grid-cols-2 gap-2">
                            <div><p className="mb-1 text-xs text-stone-600">Current</p>{category?.imageUrl ? <img className="aspect-square w-full rounded-lg object-cover" src={category.imageUrl} alt="Current artwork"/> : <div className="grid aspect-square place-items-center rounded-lg bg-white text-xs text-stone-500">No artwork</div>}</div>
                            <div><p className="mb-1 text-xs font-semibold text-[#9b1721]">AI preview</p><img className="aspect-square w-full rounded-lg object-cover" src={preview.url} alt="Generated retail category artwork"/></div>
                          </div>}
                          {generationError && <p role="alert" className="text-xs text-red-700">{generationError}</p>}
                          <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={busy} onClick={() => generate(name)} className="mrp-artwork-primary">{busy ? "Please wait…" : preview ? "Regenerate" : "Generate preview"}</button>
                            {preview?.name === name && <button type="button" disabled={busy} onClick={publish} className="mrp-artwork-primary">Use artwork</button>}
                            <button type="button" disabled={busy} onClick={() => {setStudio(null);setPreview(null);}} className="px-2 text-xs text-stone-600">Close</button>
                          </div>
                        </div>}
                        <MotionArtworkStudio category={category} locationId={locationId} disabled={Boolean(busyName)} onChanged={refreshCategories} />
                        {renameDraft?.from === name && (
                          <form onSubmit={(event) => { event.preventDefault(); saveRename(name); }} className="flex min-w-0 items-center gap-2 flex-wrap">
                            <input autoFocus value={renameDraft.value} onChange={(event) => setRenameDraft({ from: name, value: event.target.value })} onKeyDown={(event) => { if (event.key === "Escape") setRenameDraft(null); }} aria-label={`New name for ${name}`} className="h-9 min-w-0 flex-1 rounded-lg border border-[#e5e2dd] px-2.5 text-sm outline-none focus:border-[#ff2438] focus:ring-2 focus:ring-[#ff2438]/10" />
                            <button type="submit" disabled={busy || !renameDraft.value.trim()} className="mrp-artwork-primary">Save</button>
                            <button type="button" onClick={() => setRenameDraft(null)} className="shrink-0 px-1 text-xs font-semibold text-[#514d48]">Cancel</button>
                          </form>
                        )}
                        <div className="flex min-w-0 items-center gap-2 flex-wrap">
                          <span className="shrink-0 text-xs font-semibold text-[#77736f]">Video (1:1, ≤3s)</span>
                          {CATEGORY_VIDEOS.length === 0 ? (
                            <span className="min-w-0 truncate text-xs text-[#99938c]">Add .mp4 files to src/assets/category-videos</span>
                          ) : (
                            <Select value={category?.videoKey || NO_VIDEO} onValueChange={(value) => saveVideo(name, value === NO_VIDEO ? "" : value)} disabled={busy || !category}>
                              <SelectTrigger aria-label={`Video for ${name}`} className="mrp-cf-trigger h-9 min-w-0 flex-1 max-w-full text-xs">
                                <SelectValue className="mrp-cf-value truncate">{category?.videoKey || "No video"}</SelectValue>
                              </SelectTrigger>
                              <SelectContent className="mrp-cf-popup max-w-[calc(100vw-1rem)]">
                                <SelectItem value={NO_VIDEO} className="mrp-cf-item">No video</SelectItem>
                                {CATEGORY_VIDEOS.map((video) => (
                                  <SelectItem key={video.key} value={video.key} className="mrp-cf-item max-w-full">
                                    <span className="flex min-w-0 items-center gap-2.5">
                                      <video src={video.src} className="size-9 shrink-0 rounded-lg object-cover" muted playsInline preload="metadata" aria-hidden="true" />
                                      <span className="truncate">{video.key}</span>
                                    </span>
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        </div>
                        {reuse?.name === name && (
                          <div className="grid gap-2 rounded-lg bg-[#fff7f5] p-2.5">
                            <p className="text-xs font-semibold text-[#9b1721]">Images from other locations</p>
                            {sourcesQuery.isLoading ? <p className="text-xs text-[#77736f]">Looking for images…</p>
                              : imageSources.length === 0 ? <p className="text-xs leading-5 text-[#77736f]">No shared images yet. A same-named category in another location must have an image before it can be reused here.</p>
                              : imageSources.map((source) => (
                                <div key={source.categoryId} className="flex min-w-0 items-center gap-3">
                                  <img src={source.imageUrl} alt="" className="size-10 shrink-0 rounded-md border border-[#eeeae5] object-cover" />
                                  <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[#393632]">{source.locationName}</span>
                                  <button type="button" disabled={Boolean(busyName)} onClick={() => reuseFrom(source.categoryId)} className="mrp-artwork-primary">Use image</button>
                                </div>
                              ))}
                            <button type="button" onClick={() => setReuse(null)} className="justify-self-end text-xs font-semibold text-[#77736f]">Close</button>
                          </div>
                        )}
                        </div>
                    );
                  })}
                </div>}
          </div>
        </section>
  );
}

