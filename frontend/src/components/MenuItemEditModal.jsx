import { imageGenerationError } from "@/lib/imageGenerationError";
import "@/styles/menu-catalog-premium.css";
import OrderingAvailabilityField from "@/components/OrderingAvailabilityField";
import {orderingAvailability} from "@/lib/preOrderFlow";
import { useEffect, useState, useRef } from "react";
import { toast } from "sonner";
import ItemPricing from "@/components/admin/ItemPricing";
import DishPay from "@/components/admin/DishPay";
import { dishNumbers, mustAsk, numbersChanged, numbersProblem } from "@/lib/dishPay";
import { useItemPricing } from "@/hooks/useItemPricing";
import { pricingChange, savedPricing } from "@/lib/itemPricing";
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import PropTypes from "prop-types";
import { updateMenuItem, generateAiImageOptions, applyGeneratedImage } from "../services/menu-service";
import { apiClient } from "../services";
import { baseURL } from "../services";
import ComboBoxCreate from "@/components/ui/ComboBoxCreate";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { X, Wand2, Check, Loader2 } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import ClassificationSection from "@/components/admin/ClassificationSection";
import { buildMenuEditPayload } from "@/lib/menuEditPayload";
import { useLocation as useActiveLocation } from "@/context/LocationContext";

export default function MenuItemEditModal({
  item,
  startTab = "details",
  onClose,
  onSuccess,
  onPreviewChange,
}) {
  const { activeLocationId } = useActiveLocation();
  const pricing = useItemPricing(activeLocationId);
  const pricedItemRef = useRef(null); // the dish whose saved profit % is already in the form
  const previewRef = useRef(null);
  const imageFieldRef = useRef(null);
  const formRef = useRef(null); // always points to latest form — prevents stale closure in mutationFn
  const selectedAiImageRef = useRef(null); // always points to latest selectedAiImage — prevents stale closure
  const aiImageOptionsRef = useRef([]);    // always points to latest aiImageOptions — prevents stale closure

  const [form, setForm] = useState({
    name: "",
    price: "",
    category: "",
    categoryId: null,
    description: "",
    imageUrl: "",
    available: true,
    recommended: false,
    tag: "",
    tagId: null,
    orderingAvailability:"REGULAR_ONLY",
    isVeg: false,
    imageFile: null,
    previewUrl: "",
    estimatedCost: "",
    targetProfit: "",
    autoPrice: false,
  });
  const [error, setError] = useState(null);
  const [editTab, setEditTab] = useState("details");
  const queryClient = useQueryClient();

  // AI image generation state — v2
  const [aiImageOptions, setAiImageOptions] = useState([]);
  const [selectedAiImage, setSelectedAiImage] = useState(null);
  const [aiError, setAiError] = useState(null);
  const [additionalPrompt, setAdditionalPrompt] = useState("");

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    selectedAiImageRef.current = selectedAiImage;
  }, [selectedAiImage]);

  useEffect(() => {
    aiImageOptionsRef.current = aiImageOptions;
  }, [aiImageOptions]);

  const { data: allTags = [] } = useQuery({
    queryKey: ["tags"],
    queryFn: () => apiClient.get("/tags").then((r) => r.data),
    staleTime: 1000 * 60 * 5,
  });

  const createTagMutation = useMutation({
    mutationFn: (name) => apiClient.post("/tags", { name }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tags"] }),
  });

  const { data: allCategories = [] } = useQuery({
    queryKey: ["categories", activeLocationId],
    queryFn: () => apiClient.get("/categories", { params: { locationId: activeLocationId } }).then((r) => r.data),
    enabled: Boolean(activeLocationId),
    staleTime: 1000 * 60 * 5,
  });

  const createCategoryMutation = useMutation({
    mutationFn: (name) => apiClient.post("/categories", { name }, { params: { locationId: activeLocationId } }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["categories", activeLocationId] }),
  });

  const generateAiOptionsMutation = useMutation({
    mutationFn: ({ isRetry = false } = {}) =>
      generateAiImageOptions(
        item.id,
        1,
        additionalPrompt || null,
        isRetry ? aiImageOptions : [],
        activeLocationId
      ),
    onSuccess: (data) => {
      setAiImageOptions(data.imageUrls || []);
      if (selectedAiImageRef.current) {
        const original = item.imageUrl || "";
        setForm((f) => ({ ...f, imageUrl: original, previewUrl: original }));
        previewRef.current = original;
        if (onPreviewChange) onPreviewChange(original);
      }
      setSelectedAiImage(null);
      selectedAiImageRef.current = null;
      setAiError(null);
    },
    onMutate: () => setAiError(null),
    onError: (err) => setAiError(imageGenerationError(err)),
  });

  const applyAiImageMutation = useMutation({
    mutationFn: ({ selectedUrl, unselectedUrls }) =>
      applyGeneratedImage(item.id, selectedUrl, unselectedUrls, activeLocationId),
    onError: () => setAiError("Failed to clean up unselected images (non-critical)."),
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!item) {
        return;
      }
      const initialPreview = item.imageUrl || "";
      setForm({
        name: item.name || "",
        price: item.price != null ? String(item.price) : "",
        category: item?.category?.name || "",
        categoryId: item?.category?.id ?? null,
        description: item.description || "",
        imageUrl: item.imageUrl || "",
        available: item.available == null ? true : !!item.available,
        recommended: !!item.recommended,
        tag: item?.tag?.name || "",
        tagId: item?.tag?.id ?? null,
        orderingAvailability: orderingAvailability(item),
        isVeg: !!item.isVeg,
        imageFile: null,
        previewUrl: initialPreview,
        estimatedCost: item.estimatedCost != null ? String(item.estimatedCost) : "",
        targetProfit: "",
        autoPrice: false,
      });
      pricedItemRef.current = null;
      previewRef.current = initialPreview || null;
      setError(null);
      setEditTab(startTab);
      setAiImageOptions([]);
      setSelectedAiImage(null);
      setAiError(null);
      setAdditionalPrompt("");
      if (onPreviewChange) onPreviewChange(initialPreview);
    }, 0);
    return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  // Runs after the reset above. Loads once per dish, so a later refetch never overwrites what is being typed.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!item || pricedItemRef.current === item.id) return;
      if (pricing.hidden) {
        if (!pricing.ready) return;
        pricedItemRef.current = item.id;
        setForm((f) => ({ ...f, ...dishNumbers(pricing.dish(item.id)) }));
        return;
      }
      if (!pricing.terms) return;
      pricedItemRef.current = item.id;
      setForm((f) => (f.targetProfit === "" ? { ...f, ...savedPricing(item, pricing.saved(item.id), pricing.terms) } : f));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [item, pricing]);

  const computeImageSrc = (url) => {
    if (!url) return null;
    if (
      ["http://", "https://", "blob:"].some((prefix) => url.startsWith(prefix))
    )
      return url;
    return `${baseURL}${url}`;
  };

  const handleChange = (key) => (e) => {
    const value =
      e.target.type === "checkbox" ? e.target.checked : e.target.value;
    if (key === "imageUrl") {
      setSelectedAiImage(null);
      selectedAiImageRef.current = null;
      previewRef.current = value;
      setForm((f) => ({ ...f, imageUrl: value, previewUrl: value, imageFile: null }));
      if (onPreviewChange) onPreviewChange(value);
      return;
    }
    if (!pricing.hidden && ["price", "estimatedCost", "targetProfit"].includes(key)) {
      setForm((f) => pricingChange(f, key, value, pricing.gstRate(item.id), pricing.terms));
      return;
    }
    setForm((f) => ({ ...f, [key]: value }));
  };

  const dish = pricing.hidden && item ? pricing.dish(item.id) : undefined;
  // Numbers that never loaded are never sent, so a slow connection can't ask for a change nobody made.
  const asksForPrice = () => pricedItemRef.current === item.id && mustAsk(dish, formRef.current.estimatedCost, formRef.current.targetProfit) && !numbersProblem(formRef.current.estimatedCost, formRef.current.targetProfit);

  const validate = () => {
    if (!form.name.trim()) return "Name is required";
    if (pricing.hidden) return pricedItemRef.current === item.id && numbersChanged(dish, form.estimatedCost, form.targetProfit) ? numbersProblem(form.estimatedCost, form.targetProfit) : null;
    if (form.price.trim() === "" || !Number.isFinite(Number(form.price)) || Number(form.price) < 0)
      return "Valid price is required";
    // Profitability gate: cannot activate without an estimated cost
    const costMissing = form.estimatedCost.trim() === "";
    if (!costMissing && (!Number.isFinite(Number(form.estimatedCost)) || Number(form.estimatedCost) < 0)) return "Valid estimated cost is required";
    if (form.autoPrice && form.targetProfit !== "" && !(Number(form.targetProfit) >= 0 && Number(form.targetProfit) <= 1000)) return "Valid profit percentage is required";
    if (form.available && costMissing) {
      return "MISSING_COST";
    }
    return null;
  };

  // Selecting an AI thumbnail immediately updates the form so "Save Changes" picks it up
  const selectAiImage = (url) => {
    if (previewRef.current?.startsWith("blob:")) URL.revokeObjectURL(previewRef.current);
    if (imageFieldRef.current) imageFieldRef.current.value = "";
    if (selectedAiImage === url) {
      // Deselect — revert to previous imageUrl
      setSelectedAiImage(null);
      const prev = item.imageUrl || "";
      setForm((f) => ({ ...f, imageUrl: prev, previewUrl: prev, imageFile: null }));
      previewRef.current = prev;
      if (onPreviewChange) onPreviewChange(prev);
    } else {
      setSelectedAiImage(url);
      setForm((f) => ({ ...f, imageUrl: url, previewUrl: url, imageFile: null }));
      previewRef.current = url;
      if (onPreviewChange) onPreviewChange(url);
    }
  };

  // handle file selection and preview
  const handleFileChange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    // basic validation
    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image file");
      return;
    }
    const MAX_BYTES = 5 * 1024 * 1024; // 5MB
    if (file.size > MAX_BYTES) {
      setError("Image must be 5MB or smaller");
      return;
    }
    // revoke previous preview if any
    if (
      previewRef.current &&
      typeof previewRef.current === "string" &&
      previewRef.current.startsWith("blob:")
    ) {
      try {
        URL.revokeObjectURL(previewRef.current);
      } catch {
        /* ignore */
      }
    }
    setSelectedAiImage(null);
    selectedAiImageRef.current = null;
    const preview = URL.createObjectURL(file);
    previewRef.current = preview;
    setForm((f) => ({ ...f, imageFile: file, previewUrl: preview }));
    setError(null);
    if (onPreviewChange) onPreviewChange(preview);
  };

  const handleRemoveFile = () => {
    if (
      previewRef.current &&
      typeof previewRef.current === "string" &&
      previewRef.current.startsWith("blob:")
    ) {
      try {
        URL.revokeObjectURL(previewRef.current);
        imageFieldRef.current.value = "";
      } catch {
        /* ignore */
      }
    }
    setSelectedAiImage(null);
    selectedAiImageRef.current = null;
    const restoredUrl = form.imageFile ? form.imageUrl : "";
    previewRef.current = restoredUrl;
    setForm((f) => ({ ...f, imageFile: null, imageUrl: restoredUrl, previewUrl: restoredUrl }));
    if (onPreviewChange) onPreviewChange(restoredUrl);
  };

  const updateMutation = useMutation({
    mutationFn: () => {
      const f = pricing.hidden ? { ...formRef.current, asksForPrice: asksForPrice() } : formRef.current; // read latest form — never stale
      return updateMenuItem(item.id, buildMenuEditPayload(pricedItemRef.current === item.id ? f : { ...f, targetProfit: undefined }, selectedAiImageRef.current), activeLocationId);
    },
    onSuccess: async (data) => {
      // Apply selected AI image (sets aiGeneratedImage flag, status, and deletes unselected S3 files)
      if (selectedAiImageRef.current && !formRef.current.imageFile) {
        const unselected = aiImageOptionsRef.current.filter(u => u !== selectedAiImageRef.current);
        try {
          await applyAiImageMutation.mutateAsync({ selectedUrl: selectedAiImageRef.current, unselectedUrls: unselected });
        } catch {
          // Non-critical — image URL is already saved; only S3 cleanup may be incomplete
        }
      }
      if (pricing.hidden && numbersChanged(dish, formRef.current.estimatedCost, formRef.current.targetProfit)) toast.success("Sent to Bro & Bro. Nothing changes on the menu until they approve it.");
      onSuccess(data);
      onClose?.();
      queryClient.invalidateQueries({ queryKey: ["item-pricing", activeLocationId] });
      queryClient.invalidateQueries({ queryKey: ['menu', activeLocationId] });
    },
    onError: (err) => {
      console.error(err);
      const serverMsg = err?.response?.data?.message || err?.response?.data;
      if (err?.response?.data?.error === "MISSING_ESTIMATED_COST") {
        setEditTab("pricing");
        setError("MISSING_COST");
      } else {
        setError(typeof serverMsg === "string" ? serverMsg : "Failed to update menu item");
      }
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    const v = validate();
    if (v === "MISSING_COST") {
      setEditTab("pricing");
      setError("MISSING_COST");
      return;
    }
    if (v) {
      setEditTab(pricing.hidden && v !== "Name is required" || v === "Valid price is required" || v === "Valid estimated cost is required" || v === "Valid profit percentage is required" ? "pricing" : "details");
      setError(v);
      return;
    }
    setError(null);
    updateMutation.mutate();
  };

  if (!item) return null;

  return (
    <Sheet
      open={!!item}
      onOpenChange={(open) => {
        if (!open) {
          if (onPreviewChange) onPreviewChange("");
          onClose();
        }
      }}
    >
      <SheetContent className="bb-menu-editor gap-0 overflow-hidden">
        <SheetHeader className="bb-menu-editor-header shrink-0 border-b px-4 py-3 pr-14">
          <SheetTitle className="text-base font-semibold">Edit menu item</SheetTitle>
          <p className="truncate text-xs text-muted-foreground">{item.name}</p>
        </SheetHeader>
        <nav aria-label="Edit menu item sections" className="bb-menu-editor-tabs grid shrink-0 grid-cols-4 gap-1 border-b px-2 py-2">
          {[["details", "Details"], ["pricing", pricing.hidden ? "Your pay" : "Pricing"], ["media", "Media"], ["settings", "Settings"]].map(([id, label]) => (
            <button key={id} type="button" aria-pressed={editTab === id}
              onClick={() => setEditTab(id)}
              className={"min-h-10 rounded-md px-1 text-xs font-medium transition-colors " + (editTab === id ? "bg-background text-primary shadow-sm ring-1 ring-border" : "text-muted-foreground hover:bg-background")}>
              {label}
            </button>
          ))}
        </nav>
        <form
          id="edit-menu-form"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4"
          onInvalidCapture={(event) => { const panel = event.target.closest("[data-edit-panel]"); if (panel) setEditTab(panel.dataset.editPanel); }}
          onSubmit={handleSubmit}
        >
          <div className="space-y-3">
            <div data-edit-panel="details" className={editTab === "details" ? "" : "hidden"}>
            <FieldSet className="gap-3">

              <FieldGroup className="mt-2 grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel>Name</FieldLabel>
                  <FieldContent>
                    <Input
                      value={form.name}
                      onChange={handleChange("name")}
                      placeholder="Item name"
                    />
                  </FieldContent>
                </Field>

                  <Field>
                    <FieldLabel>Category</FieldLabel>
                    <FieldContent>
                      <ComboBoxCreate
                        items={allCategories.map((c) => ({ id: c.id, name: c.name }))}
                        value={form.category}
                        onSelect={(item) => setForm((f) => ({ ...f, category: item.name, categoryId: item.id }))}
                        onCreate={(name) => createCategoryMutation.mutateAsync(name)}
                        creating={createCategoryMutation.isPending}
                        placeholder="Select or create category…"
                      />
                    </FieldContent>
                  </Field>

                  <Field>
                    <FieldLabel>Tag</FieldLabel>
                    <FieldContent>
                      <ComboBoxCreate
                        items={allTags.map((t) => ({ id: t.id, name: t.name }))}
                        value={form.tag}
                        onSelect={(item) => setForm((f) => ({ ...f, tag: item.name, tagId: item.id }))}
                        onCreate={(name) => createTagMutation.mutateAsync(name)}
                        creating={createTagMutation.isPending}
                        placeholder="Select or create tag…"
                      />
                    </FieldContent>
                  </Field>

                <Field className="sm:col-span-2">
                  <FieldLabel>Description</FieldLabel>
                  <FieldContent>
                    <Textarea
                      value={form.description}
                      onChange={handleChange("description")}
                      placeholder="Optional description"
                      rows={3}
                      className="resize-none"
                    />
                  </FieldContent>
                </Field>
              </FieldGroup>
            </FieldSet>
            </div>
            <div data-edit-panel="pricing" className={editTab === "pricing" ? "" : "hidden"}>
              <FieldSet className="gap-3">
                {pricing.hidden ? <DishPay form={form} dish={dish} failed={pricing.isError} onCost={handleChange("estimatedCost")} onProfit={handleChange("targetProfit")} />
                : <ItemPricing form={form} terms={pricing.terms} gstRate={pricing.gstRate(item.id)} failed={pricing.isError}
                  onPrice={handleChange("price")} onCost={handleChange("estimatedCost")} onProfit={handleChange("targetProfit")} />}
              </FieldSet>
            </div>
            <div data-edit-panel="media" className={editTab === "media" ? "" : "hidden"}>
            <FieldSet className="gap-3">


              <FieldGroup className="mt-2 grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel>Upload photo <span className="text-muted-foreground text-xs font-normal">· up to 5 MB</span></FieldLabel>
                  <FieldContent>
                    <div className="flex items-center gap-4">
                      <Input
                        type="file"
                        ref={imageFieldRef}
                        accept="image/*"
                        onChange={handleFileChange}
                      />
                    </div>

                  </FieldContent>
                </Field>

                <Field>
                  <FieldLabel>Image URL</FieldLabel>
                  <FieldContent>
                    <Input
                      value={form.imageUrl}
                      onChange={handleChange("imageUrl")}
                      placeholder="https://..."
                      disabled={!!form.imageFile}
                    />
                  </FieldContent>
                </Field>

                {form.previewUrl && (
                  <div className="sm:col-span-2 flex flex-col items-start gap-3">
                    <span className="text-sm font-medium">Preview</span>
                    <div className="relative">
                      <img
                        src={computeImageSrc(form.previewUrl)}
                        alt="Preview"
                        className="h-24 w-24 rounded-xl object-cover border"
                      />
                      {form.previewUrl && (
                        <Button
                          variant="outline"
                          size="icon"
                          type="button"
                          onClick={handleRemoveFile}
                          className="absolute -top-2 -right-2 h-7 w-7 rounded-full p-0"
                        >
                          <X className="size-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </FieldGroup>

              {/* AI image studio */}
              <div className="bb-menu-ai-studio">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <Wand2 className="size-4 text-[#a61e38]" />
                    <span className="text-sm font-medium text-[#a61e38]">AI image studio</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="border-rose-200 text-[#a61e38] hover:bg-rose-50"
                    disabled={generateAiOptionsMutation.isPending}
                    onClick={() => generateAiOptionsMutation.mutate({ isRetry: false })}
                  >
                    {generateAiOptionsMutation.isPending ? (
                      <><Loader2 className="size-3.5 mr-1 animate-spin" />Generating…</>
                    ) : (
                      <><Wand2 className="size-3.5 mr-1" />{aiImageOptions.length > 0 ? "Regenerate" : "Generate Image"}</>
                    )}
                  </Button>
                </div>

                <p className="text-xs text-muted-foreground">If this dish is queued in a paused batch, generating a preview moves only this dish to manual generation. The rest of the batch stays paused.</p>

                {/* Additional prompt hint — shown always so admin can pre-fill before first generation too */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-[#a61e38]">
                    Prompt <span className="text-muted-foreground font-normal">(optional)</span>
                  </label>
                  <div className="flex gap-2 mt-1">
                    <Textarea
                      value={additionalPrompt}
                      onChange={(e) => setAdditionalPrompt(e.target.value)}
                      placeholder="e.g. Warm lighting, fresh garnish"
                      rows={2}
                      className="resize-none text-xs bg-white border-rose-100 focus:border-rose-300"
                      disabled={generateAiOptionsMutation.isPending}
                    />
                    {aiImageOptions.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="self-end shrink-0 border-rose-300 text-[#a61e38] hover:bg-rose-50"
                        disabled={generateAiOptionsMutation.isPending || !additionalPrompt.trim()}
                        onClick={() => generateAiOptionsMutation.mutate({ isRetry: true })}
                        title="Retry generation with your prompt hint"
                      >
                        {generateAiOptionsMutation.isPending && additionalPrompt.trim() ? (
                          <><Loader2 className="size-3.5 mr-1 animate-spin" />Retrying…</>
                        ) : (
                          <><Wand2 className="size-3.5 mr-1" />Retry</>
                        )}
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground font-medium">
                    One image per request. Verify the result before generating again.
                  </p>
                </div>

                {aiError && (
                  <p className="bb-menu-ai-error" role="alert">{aiError}</p>
                )}

                {aiImageOptions.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      Click the image to select it — it will be saved when you click <strong>Save Changes</strong>.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      {aiImageOptions.map((url, idx) => (
                        <button
                          key={`${url}-${idx}`}
                          type="button"
                          onClick={() => selectAiImage(url)}
                          className={`relative rounded-xl overflow-hidden border-2 transition-all ${
                            selectedAiImage === url
                              ? "border-rose-500 ring-2 ring-rose-300"
                              : "border-transparent hover:border-rose-200"
                          }`}
                        >
                          <img
                            src={url}
                            alt="AI generated"
                            className="h-24 w-24 object-cover"
                          />
                          {selectedAiImage === url && (
                            <div className="absolute inset-0 bg-rose-500/20 flex items-center justify-center">
                              <Check className="size-6 text-[#a61e38] bg-white rounded-full p-0.5" />
                            </div>
                          )}
                        </button>
                      ))}
                    </div>
                    {selectedAiImage && (
                      <p className="text-xs text-[#a61e38] font-medium flex items-center gap-1">
                        <Check className="size-3" />
                        AI image selected — click <strong>Save Changes</strong> below to save it.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </FieldSet>

            </div>
            <div data-edit-panel="settings" className={editTab === "settings" ? "" : "hidden"}>
            <OrderingAvailabilityField value={form.orderingAvailability} onChange={value=>setForm(f=>({...f,orderingAvailability:value}))} retail={item?.productType==="RETAIL_PRODUCT"}/>
            {/* ── Meal Recommendation Classification ── */}
            {item?.id && (
              <div className="mb-4">
                <ClassificationSection itemId={item.id} />
              </div>
            )}

            <FieldSet className="mt-6">
              <FieldLegend className="font-medium">Attributes</FieldLegend>
              <FieldDescription className="mt-1 text-sm text-muted-foreground">
                Configure the item's availability and tags.
              </FieldDescription>

              <FieldGroup className="md:max-w-sm">
                <Field className="md:max-w-sm" orientation="horizontal">
                  <FieldContent>
                    <FieldLabel htmlFor="available-edit">Available</FieldLabel>
                    <FieldDescription>
                      Show this item on the menu
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id="available-edit"
                    checked={form.available}
                    onCheckedChange={(c) =>
                      handleChange("available")({
                        target: { type: "checkbox", checked: c },
                      })
                    }
                  />
                </Field>

                <Field className="md:max-w-sm" orientation="horizontal">
                  <FieldContent>
                    <FieldLabel htmlFor="recommended-edit">
                      Recommended
                    </FieldLabel>
                    <FieldDescription>
                      Show this item in recommendations
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id="recommended-edit"
                    checked={form.recommended}
                    onCheckedChange={(c) =>
                      handleChange("recommended")({
                        target: { type: "checkbox", checked: c },
                      })
                    }
                  />
                </Field>

                <Field className="md:max-w-sm" orientation="horizontal">
                  <FieldContent className="space-y-0.5">
                    <FieldLabel htmlFor="isVeg-edit">Veg Item</FieldLabel>
                    <FieldDescription>
                      Mark as strictly vegetarian
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id="isVeg-edit"
                    checked={form.isVeg}
                    onCheckedChange={(c) =>
                      handleChange("isVeg")({
                        target: { type: "checkbox", checked: c },
                      })
                    }
                  />
                </Field>
              </FieldGroup>
            </FieldSet>

            </div>
            {error === "MISSING_COST" ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 flex items-start gap-2">
                <span className="text-amber-500 mt-0.5 shrink-0">⚠</span>
                <span>
                  <strong>Estimated cost required to activate.</strong>{" "}
                  Set an Estimated Cost above, or toggle <em>Available</em> off to save as a draft.
                </span>
              </div>
            ) : error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            ) : null}
          </div>
        </form>
        <SheetFooter className="bb-menu-editor-footer shrink-0 flex-row gap-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button
            size="lg"
            type="submit"
            form="edit-menu-form"
            className="flex-1"
            disabled={updateMutation.isPending || generateAiOptionsMutation.isPending}
          >
            {updateMutation.isPending ? "Saving..." : "Save Changes"}
          </Button>
          <Button
            size="lg"
            type="button"
            variant="outline"
            className="flex-1"
            onClick={() => {
              if (onPreviewChange) onPreviewChange("");
              onClose();
            }}
          >
            Cancel
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

MenuItemEditModal.propTypes = {
  item: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onSuccess: PropTypes.func,
  onPreviewChange: PropTypes.func,
};
