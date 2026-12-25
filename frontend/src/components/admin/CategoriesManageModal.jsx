import FastImage from "@/components/shared/FastImage";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  PlusIcon,
  TrashIcon,
  TagIcon,
  BowlFoodIcon,
  MagnifyingGlassIcon,
  ArrowCounterClockwiseIcon,
  UploadSimpleIcon,
  SparkleIcon,
  CaretUpIcon,
  CaretDownIcon,
  CameraIcon,
  ImageBrokenIcon,
  DotsThreeVerticalIcon,
  PencilSimpleIcon,
  ArrowLineUpIcon,
  ArrowsDownUpIcon,
} from "@phosphor-icons/react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { DIALOG_SURFACE, PAGE_SURFACE } from "@/components/admin/toolSurface";

import {
  createCategory,
  updateCategory,
  deleteCategory,
  getDeletedCategories,
  restoreCategory,
  reorderCategory,
  uploadCategoryImage,
  removeCategoryImage,
  generateCategoryImage,
  applyGeneratedCategoryImage,
} from "@/services/category-service";
import { getDeletedMenuItems, restoreMenuItem } from "@/services/menu-service";
import { categoriesOptions, menuOptions } from "@/query/options/menu";
import { menuDishes } from "@/lib/customerHomePresentation";
import { useLocation as useActiveLocation } from "@/context/LocationContext";

/**
 * One category: photo, full name, item count and a single actions menu.
 * AI images are always previewed first and saved only when the admin accepts.
 */
function CategoryRow({ category, count, index, total, reordering, busy, activeLocationId, onChanged, onMove, onRename, onDelete }) {
  const fileInputRef = useRef(null);
  const [preview, setPreview] = useState(null); // { imageUrl }
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(category.name);
  const name = category.name;

  const uploadMut = useMutation({
    mutationFn: (file) => uploadCategoryImage(category.id, file, activeLocationId),
    onSuccess: () => { onChanged(); toast.success("Photo updated"); },
    onError: (err) => toast.error(err?.response?.data?.message || "Couldn't upload the photo"),
  });
  const removeMut = useMutation({
    mutationFn: () => removeCategoryImage(category.id, activeLocationId),
    onSuccess: () => { onChanged(); toast.success("Photo removed"); },
    onError: () => toast.error("Couldn't remove the photo"),
  });
  const generateMut = useMutation({
    mutationFn: () => generateCategoryImage(category.id, activeLocationId),
    onSuccess: (res) => setPreview({ imageUrl: res.imageUrl }),
    onError: (err) => toast.error(err?.response?.data?.message || "AI photo generation failed"),
  });
  const applyMut = useMutation({
    mutationFn: () => applyGeneratedCategoryImage(category.id, activeLocationId, preview.imageUrl, preview.imageUrl),
    onSuccess: () => { onChanged(); setPreview(null); toast.success("AI photo saved"); },
    onError: () => toast.error("Couldn't save the AI photo"),
  });
  const imageBusy = uploadMut.isPending || removeMut.isPending || generateMut.isPending;

  const submitRename = (e) => {
    e.preventDefault();
    const next = draft.trim();
    if (!next || next === name) { setEditing(false); setDraft(name); return; }
    onRename(category, next, () => setEditing(false));
  };

  const imageItems = <>
    <DropdownMenuItem onClick={() => fileInputRef.current?.click()}><UploadSimpleIcon size={16} /> Upload photo</DropdownMenuItem>
    <DropdownMenuItem onClick={() => generateMut.mutate()}><SparkleIcon size={16} /> Generate photo with AI</DropdownMenuItem>
    {category.imageUrl && <DropdownMenuItem onClick={() => removeMut.mutate()}><ImageBrokenIcon size={16} /> Remove photo</DropdownMenuItem>}
  </>;

  return (
    <li className="flex items-center gap-3 rounded-xl border border-border bg-card p-2.5">
      <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        onChange={(e) => { const file = e.target.files?.[0]; if (file) uploadMut.mutate(file); e.target.value = ""; }} />

      <DropdownMenu>
        <DropdownMenuTrigger disabled={reordering}
          className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={category.imageUrl ? `Change photo for ${name}` : `Add photo for ${name}`}>
          {category.imageUrl
            ? <FastImage src={category.imageUrl} alt="" className="size-full object-cover" />
            : <span className="flex size-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-muted-foreground"><CameraIcon size={18} />Add</span>}
          {imageBusy && <span className="absolute inset-0 flex items-center justify-center bg-background/70 text-[10px] font-semibold">{generateMut.isPending ? "AI…" : "…"}</span>}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">{imageItems}</DropdownMenuContent>
      </DropdownMenu>

      <div className="min-w-0 flex-1">
        {editing ? (
          <form onSubmit={submitRename} className="flex items-center gap-1.5">
            <Input autoFocus value={draft} maxLength={80} onChange={(e) => setDraft(e.target.value)} aria-label={`New name for ${name}`} className="h-9"
              onKeyDown={(e) => { if (e.key === "Escape") { setEditing(false); setDraft(name); } }} />
            <Button type="submit" size="sm" disabled={busy || !draft.trim()}>Save</Button>
          </form>
        ) : (
          <>
            <p className="break-words text-sm font-semibold leading-snug">{name}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {count} {count === 1 ? "item" : "items"}{!category.imageUrl && " · No photo"}
            </p>
          </>
        )}
      </div>

      {reordering ? (
        <div className="flex shrink-0 items-center gap-1">
          <Button type="button" variant="outline" size="icon" className="size-10" disabled={index === 0 || busy}
            onClick={() => onMove(index, -1)} aria-label={`Move ${name} up`}><CaretUpIcon size={18} /></Button>
          <Button type="button" variant="outline" size="icon" className="size-10" disabled={index === total - 1 || busy}
            onClick={() => onMove(index, 1)} aria-label={`Move ${name} down`}><CaretDownIcon size={18} /></Button>
        </div>
      ) : !editing && (
        <DropdownMenu>
          <DropdownMenuTrigger className="grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={`Actions for ${name}`}>
            <DotsThreeVerticalIcon size={20} weight="bold" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={() => { setDraft(name); setEditing(true); }}><PencilSimpleIcon size={16} /> Rename</DropdownMenuItem>
            {imageItems}
            {index > 0 && <DropdownMenuItem onClick={() => onMove(index, -index)}><ArrowLineUpIcon size={16} /> Move to top</DropdownMenuItem>}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => onDelete(category, count)}><TrashIcon size={16} /> Delete category</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <Dialog open={!!preview} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>AI photo for {name}</DialogTitle>
            <DialogDescription>Check the photo before it's saved to this category.</DialogDescription>
          </DialogHeader>
          {preview && <>
            <img src={preview.imageUrl} alt="" className="aspect-square w-full rounded-lg object-cover" />
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" disabled={generateMut.isPending} onClick={() => generateMut.mutate()}>{generateMut.isPending ? "Generating…" : "Try again"}</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setPreview(null)}>Cancel</Button>
              <Button type="button" size="sm" disabled={applyMut.isPending} onClick={() => applyMut.mutate()}>{applyMut.isPending ? "Saving…" : "Use this photo"}</Button>
            </div>
          </>}
        </DialogContent>
      </Dialog>
    </li>
  );
}

export default function CategoriesManageModal({
  open,
  onOpenChange,
  asPage = false,
  view = "all", // "all" (tabs) | "active" (categories only) | "trash" (deleted categories and items only)
}) {
  const S = asPage ? PAGE_SURFACE : DIALOG_SURFACE;
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [tabState, setTab] = useState("active"); // "active" | "trash"
  const tab = view === "all" ? tabState : view;
  const [reordering, setReordering] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null); // { category, count }
  const queryClient = useQueryClient();
  const { activeLocationId } = useActiveLocation();

  const { data: categories = [], isLoading: loadingCategories } = useQuery({
    ...categoriesOptions(activeLocationId),
    enabled: open || asPage,
  });

  const { data: deletedCategories = [], isLoading: loadingDeleted } = useQuery({
    queryKey: ["categories-deleted", activeLocationId],
    queryFn:  () => getDeletedCategories(activeLocationId),
    enabled:  (open || asPage) && tab === "trash" && Boolean(activeLocationId),
  });

  const { data: deletedMenuItems = [], isLoading: loadingDeletedItems } = useQuery({
    queryKey: ["menu-deleted", activeLocationId],
    queryFn:  () => getDeletedMenuItems(activeLocationId),
    enabled:  (open || asPage) && tab === "trash" && Boolean(activeLocationId),
  });

  const { data: menu = [] } = useQuery({ ...menuOptions({ locationId: activeLocationId }), select: menuDishes });

  const counts = menu.reduce((acc, item) => {
    const name = item.category?.name;
    if (!name) return acc;
    acc[name] = (acc[name] ?? 0) + 1;
    return acc;
  }, {});

  // Categories already arrive ordered by displayOrder (then name) from the
  // backend — preserve that order here so the up/down reorder controls make
  // sense, rather than re-sorting alphabetically.
  const sortedCategories = categories;

  const knownNames = sortedCategories.map((c) => c.name);

  const filtered = search.trim()
    ? sortedCategories.filter((c) =>
        c.name?.toLowerCase().includes(search.trim().toLowerCase()),
      )
    : sortedCategories;

  // Moving renumbers the whole list 0..n so equal or missing display orders can't stall a move.
  const reorderMutation = useMutation({
    mutationFn: async (ordered) => {
      const changes = ordered.map((cat, i) => ({ cat, i })).filter(({ cat, i }) => cat.displayOrder !== i);
      for (const { cat, i } of changes) await reorderCategory(cat.id, i, activeLocationId);
    },
    onMutate: async (ordered) => {
      const key = categoriesOptions(activeLocationId).queryKey;
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData(key);
      queryClient.setQueryData(key, ordered.map((cat, i) => ({ ...cat, displayOrder: i })));
      return { previous, key };
    },
    onError: (_e, _v, ctx) => {
      if (ctx) queryClient.setQueryData(ctx.key, ctx.previous);
      toast.error("Couldn't save the new order");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["categories", activeLocationId] }),
  });

  const moveCategory = (index, delta) => {
    const target = Math.max(0, Math.min(sortedCategories.length - 1, index + delta));
    if (target === index) return;
    const next = [...sortedCategories];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    reorderMutation.mutate(next);
  };

  const renameMutation = useMutation({
    mutationFn: ({ id, name }) => updateCategory(id, { name }, activeLocationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories", activeLocationId] });
      queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
      toast.success("Category renamed");
    },
    onError: (err) => toast.error(err?.response?.data?.message || "Couldn't rename the category"),
  });
  const renameCategory = (category, name, done) => {
    if (knownNames.some((n) => n?.toLowerCase() === name.toLowerCase() && n !== category.name)) {
      toast.error("A category with this name already exists");
      return;
    }
    renameMutation.mutate({ id: category.id, name }, { onSuccess: done });
  };

  const createMutation = useMutation({
    mutationFn: (name) => createCategory({ name }, activeLocationId),
    onSuccess: () => {
      setNewName("");
      queryClient.invalidateQueries({ queryKey: ["categories", activeLocationId] });
      queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
      toast.success("Category created");
    },
    onError: (err) => {
      toast.error(
        err?.response?.data?.message || err?.message || "Failed to create category",
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => deleteCategory(id, activeLocationId),
    onSuccess: () => {
      setPendingDelete(null);
      queryClient.invalidateQueries({ queryKey: ["categories", activeLocationId] });
      queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
      toast.success("Category deleted");
    },
    onError: (err) => {
      toast.error(
        err?.response?.data?.message || err?.message || "Failed to delete category",
      );
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id) => restoreCategory(id, activeLocationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories", activeLocationId] });
      queryClient.invalidateQueries({ queryKey: ["categories-deleted", activeLocationId] });
      queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
      toast.success("Category restored");
    },
    onError: (err) => {
      toast.error(
        err?.response?.data?.message || err?.message || "Failed to restore category",
      );
    },
  });

  const restoreItemMutation = useMutation({
    mutationFn: (id) => restoreMenuItem(id, activeLocationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
      queryClient.invalidateQueries({ queryKey: ["menu-deleted", activeLocationId] });
      toast.success("Menu item restored");
    },
    onError: (err) => {
      toast.error(err?.response?.data?.message || err?.message || "Failed to restore item");
    },
  });

  const handleCreate = (e) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    if (
      knownNames.some((n) => n?.toLowerCase() === name.toLowerCase())
    ) {
      toast.error("A category with this name already exists");
      return;
    }
    createMutation.mutate(name);
  };

  return (
    <S.Root open={open} onOpenChange={onOpenChange}>
      <S.Content className="max-h-[85vh] overflow-hidden flex flex-col p-0 gap-0">
        <S.Header className="p-5 pb-3 border-b text-left">
          <S.Title className="flex items-center gap-2">
            {view === "trash" ? <TrashIcon weight="bold" /> : <TagIcon weight="bold" />}
            {view === "trash" ? "Menu Trash" : asPage ? "Category Management" : "Menu categories"}
          </S.Title>
          <S.Description>
            {view === "trash"
              ? "Deleted categories and menu items. Restore anything you removed by mistake."
              : "Customers see categories in this order. Tap a photo to change it, or ⋯ for more."}
          </S.Description>
        </S.Header>

        {/* ── Tabs ── */}
        {view === "all" && <div className="flex border-b px-5 gap-4">
          {[
            { key: "active", label: "Active" },
            {
              key: "trash",
              label: `Trash${
                (deletedCategories.length + deletedMenuItems.length) > 0
                  ? ` (${deletedCategories.length + deletedMenuItems.length})`
                  : ""
              }`,
            },
          ].map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => { setTab(key); setReordering(false); }}
              className={cn(
                "py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors",
                tab === key
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>}

        {tab === "active" && (
          <>
            <div className="flex flex-col gap-2 border-b px-5 py-3">
              {!reordering && <form onSubmit={handleCreate} className="flex gap-2">
                <Input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="New category name"
                  aria-label="New category name"
                  className="h-10"
                  maxLength={80}
                  disabled={createMutation.isPending}
                />
                <Button type="submit" disabled={!newName.trim() || createMutation.isPending} className="h-10 shrink-0">
                  <PlusIcon data-icon="inline-start" />
                  Add
                </Button>
              </form>}
              <div className="flex items-center gap-2">
                {!reordering && sortedCategories.length > 6 && <div className="relative flex-1">
                  <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search categories" aria-label="Search categories" className="h-9 pl-9" />
                </div>}
                {reordering && <p className="flex-1 text-xs text-muted-foreground">Use the arrows to move categories. Changes save right away.</p>}
                {sortedCategories.length > 1 && <Button type="button" variant={reordering ? "default" : "outline"} size="sm" className="h-9 shrink-0"
                  onClick={() => { setReordering((v) => !v); setSearch(""); }}>
                  {reordering ? "Done" : <><ArrowsDownUpIcon size={16} data-icon="inline-start" /> Reorder</>}
                </Button>}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3">
              {loadingCategories ? (
                <div className="space-y-2">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-[76px] animate-pulse rounded-xl border border-border bg-muted/50" />
                  ))}
                </div>
              ) : sortedCategories.length === 0 ? (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  No categories yet. Add one above to get started.
                </div>
              ) : filtered.length === 0 ? (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  No categories match "{search}".
                </div>
              ) : (
                <ul className="flex flex-col gap-2">
                  {(reordering ? sortedCategories : filtered).map((cat) => {
                    const index = sortedCategories.indexOf(cat);
                    return (
                      <CategoryRow
                        key={cat.id ?? cat.name}
                        category={cat}
                        count={counts[cat.name] ?? 0}
                        index={index}
                        total={sortedCategories.length}
                        reordering={reordering}
                        busy={reorderMutation.isPending || renameMutation.isPending}
                        activeLocationId={activeLocationId}
                        onChanged={() => queryClient.invalidateQueries({ queryKey: ["categories", activeLocationId] })}
                        onMove={moveCategory}
                        onRename={renameCategory}
                        onDelete={(category, count) => setPendingDelete({ category, count })}
                      />
                    );
                  })}
                </ul>
              )}
            </div>

            <AlertDialog open={!!pendingDelete} onOpenChange={(v) => !v && setPendingDelete(null)}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete "{pendingDelete?.category.name}"?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {pendingDelete?.count
                      ? `Its ${pendingDelete.count} ${pendingDelete.count === 1 ? "item" : "items"} will also be hidden from the menu. `
                      : ""}
                    You can restore it from the Trash tab.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => pendingDelete && deleteMutation.mutate(pendingDelete.category.id)}
                    disabled={deleteMutation.isPending}
                    className="bg-destructive text-white hover:bg-destructive/90"
                  >
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}

        {tab === "trash" && (
          <div className="flex-1 overflow-y-auto px-5 py-3 space-y-5">

            {/* ── Deleted Categories ── */}
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-2">
                <TagIcon size={12} /> Categories
              </p>
              {loadingDeleted ? (
                <div className="space-y-2">
                  {Array.from({ length: 2 }).map((_, i) => (
                    <div key={i} className="h-14 rounded-md border border-border bg-muted/50 animate-pulse" />
                  ))}
                </div>
              ) : deletedCategories.length === 0 ? (
                <p className="text-xs text-zinc-400 italic">No deleted categories.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {deletedCategories.map((cat) => (
                    <li key={cat.id} className="flex items-center gap-3 p-2.5 rounded-md border border-border bg-card opacity-70">
                      <div className="size-8 rounded-md flex items-center justify-center bg-muted text-muted-foreground shrink-0">
                        <TagIcon size={14} weight="bold" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate line-through text-muted-foreground">{cat.name}</p>
                        <p className="text-[11px] text-muted-foreground">Restoring also restores its menu items</p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="shrink-0 gap-1.5 text-xs"
                        disabled={restoreMutation.isPending}
                        onClick={() => restoreMutation.mutate(cat.id)}
                      >
                        <ArrowCounterClockwiseIcon size={13} />
                        Restore
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* ── Deleted Menu Items ── */}
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-2">
                <BowlFoodIcon size={12} /> Menu Items
              </p>
              {loadingDeletedItems ? (
                <div className="space-y-2">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="h-14 rounded-md border border-border bg-muted/50 animate-pulse" />
                  ))}
                </div>
              ) : deletedMenuItems.length === 0 ? (
                <p className="text-xs text-zinc-400 italic">No deleted menu items.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {deletedMenuItems.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 p-2.5 rounded-md border border-border bg-card opacity-70">
                      <div className="size-8 rounded-md overflow-hidden bg-muted shrink-0">
                        {item.imageUrl ? (
                          <FastImage sizes="64px" src={item.imageUrl} alt={item.name} className="size-full object-cover opacity-60" />
                        ) : (
                          <div className="size-full flex items-center justify-center text-zinc-300 text-base">🍽️</div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate line-through text-muted-foreground">{item.name}</p>
                        <p className="text-[11px] text-muted-foreground">{item.categoryName ?? "No category"}</p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="shrink-0 gap-1.5 text-xs"
                        disabled={restoreItemMutation.isPending}
                        onClick={() => restoreItemMutation.mutate(item.id)}
                      >
                        <ArrowCounterClockwiseIcon size={13} />
                        Restore
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

          </div>
        )}
      </S.Content>
    </S.Root>
  );
}
