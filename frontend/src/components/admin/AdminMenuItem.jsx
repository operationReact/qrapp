import FastImage from "@/components/shared/FastImage";
import { useState, useRef, useEffect } from "react";
import PropTypes from "prop-types";
import { baseURL } from "../../services";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import {
  ArchiveIcon,
  CheckIcon,
  CurrencyInrIcon,
  DotsThreeVerticalIcon,
  EyeIcon,
  EyeSlashIcon,
  LeafIcon,
  ImageIcon,
  PencilSimpleLineIcon,
  StarIcon,
  TrashIcon,
  XIcon,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { getMarginClass } from "@/lib/menuMargin";
import { profitAfterCharges, profitWords } from "@/lib/itemPricing";
import { money } from "@/lib/menuReviews";

// ── Quality score ──────────────────────────────────────────────────────────
function computeQuality(item) {
  let score = 0;
  if (item.imageUrl)           score += 20; // has image
  if (item.estimatedCost != null) score += 20; // has cost
  if (item.category?.name)     score += 15; // has category
  if (item.description?.trim()) score += 15; // has description
  if (item.tag?.name)          score += 10; // has tag
  if (item.recommended)        score += 10; // is recommended
  if (item.available)          score += 10; // is live
  return score; // out of 100
}

function qualityTier(score) {
  if (score >= 80) return {
    label: "Excellent",
    chipCls: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotCls: "bg-emerald-500",
  };
  if (score >= 50) return {
    label: "Good",
    chipCls: "bg-yellow-50 text-yellow-700 border-yellow-200",
    dotCls: "bg-yellow-400",
  };
  return {
    label: "Needs Work",
    chipCls: "bg-red-50 text-red-600 border-red-200",
    dotCls: "bg-red-500",
  };
}

// ── Main component ─────────────────────────────────────────────────────────
export default function AdminMenuItem({
  item, terms, gstRate, promised, priceHidden = false, operatorCredit, profitPercent, onAskChange, onEdit, onDelete, onQuickUpdate, onSetCost, onImageError, isUpdating, isSavingCost,
}) {
  const [imgError,         setImgError]         = useState(false);
  const [costOpen,         setCostOpen]         = useState(false);
  const [costInput,        setCostInput]        = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const costInputRef = useRef(null);

  // Only a super admin sees the price and changes a cost here. Everyone else asks, and Bro & Bro approves.
  const operatorView = operatorCredit !== undefined;
  const openCostEditor = () => {
    if (priceHidden) { onAskChange(item); return; }
    setCostInput(item.estimatedCost != null ? String(item.estimatedCost) : "");
    setCostOpen(true);
  };

  useEffect(() => {
    if (costOpen) costInputRef.current?.focus();
  }, [costOpen]);

  const handleSaveCost = () => {
    const raw = costInput.trim();
    const val = raw === "" ? null : Number(raw);
    if (raw !== "" && (isNaN(val) || val < 0)) return;
    onSetCost(item, val);
    setCostOpen(false);
  };

  const computeImageSrc = (url) => {
    if (!url) return null;
    if (url.startsWith("http")) return url;
    return `${baseURL}${url}`;
  };

  const imageSrc = computeImageSrc(item.imageUrl);
  useEffect(() => { setImgError(false); }, [imageSrc]);
  const veg =
    item.isVeg === true || item.isVeg === "true" ||
    item.isVeg === 1    || item.isVeg === "1";

  const hasCost  = item.estimatedCost != null && Number(item.estimatedCost) >= 0;
  const isActive = item.available;
  const price    = Number(item.price || 0);
  // What is left after GST, the payment fee and any vendor charges, compared with the cost, as in the price editor.
  const profitFor = (cost) => profitAfterCharges(price, cost, gstRate, terms, promised);
  const profit       = hasCost ? profitFor(item.estimatedCost) : null;

  const qualityScore = computeQuality(item);
  const tier         = qualityTier(qualityScore);

  // live preview of the profit while typing in cost editor
  const previewCost   = costInput !== "" && !isNaN(Number(costInput)) && Number(costInput) >= 0 ? Number(costInput) : null;
  const previewProfit = previewCost != null ? profitFor(previewCost) : null;

  return (
    <>
      <article
        className={cn(
          "bb-catalog-product group",
          !isActive && "opacity-75",
        )}
      >
        {/* ══ CLICKABLE HEADER — tap anywhere here to open Edit ════════ */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onEdit(item)}
          onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onEdit(item); } }}
          className="bb-catalog-product-head"
        >
          {/* Thumbnail */}
          <div className="bb-catalog-thumbnail">
            {imageSrc && !imgError ? (
              <FastImage
                src={imageSrc}
                alt={item.name}
                onError={() => {
                  setImgError(true);
                  onImageError?.(item.id);
                }}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            ) : (
              <div className="bb-catalog-placeholder" aria-label="No product image"><ImageIcon size={24} weight="duotone" aria-hidden="true" /></div>
            )}
            {/* Veg/non-veg dot */}
            <div
              className={cn(
                "absolute top-1 left-1 p-0.5 border-2 bg-white rounded-sm size-4 flex items-center",
                veg ? "border-accent-400" : "border-red-600",
              )}
            >
              <span className={cn("size-full rounded-full", veg ? "bg-accent-400" : "bg-red-600")} />
            </div>
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
            {/* Name row + quality badge */}
            <div className="flex items-start justify-between gap-1">
              <h3 className="bb-catalog-product-name">
                {item.name}
              </h3>
              {/* Quality score badge */}
              <span title={`Catalog quality: ${qualityScore}/100 · ${tier.label}`} className={cn(
                "bb-catalog-quality",
                tier.chipCls,
              )}>
                <span className={cn("size-1.5 rounded-full", tier.dotCls)} />
                <strong>{qualityScore}</strong>
              </span>
            </div>

            {/* Category · Tag */}
            <div className="flex gap-1 items-center">
              {item.category?.name && (
                <span className="text-xs text-muted-foreground capitalize truncate">{item.category.name}</span>
              )}
              {item.category?.name && item.tag?.name && (
                <span className="text-[10px] text-muted-foreground shrink-0">·</span>
              )}
              {item.tag?.name && (
                <span className="text-xs text-muted-foreground truncate">{item.tag.name}</span>
              )}
            </div>

            <div className="bb-catalog-price-line">
              {!priceHidden && <p className="bb-catalog-price">₹{item.price}</p>}
              {operatorView && operatorCredit !== null && <p className="bb-catalog-price">{money(operatorCredit)}</p>}
              {priceHidden
                ? <span className={cn("bb-catalog-margin", (operatorView ? operatorCredit === null : !hasCost) ? "text-amber-700" : getMarginClass(1))}>{operatorView ? (operatorCredit === null ? "Payout not approved yet" : `You receive${profitPercent == null ? "" : `, profit ${Number(profitPercent)}% of cost`}`) : !hasCost ? "Cost missing" : profitPercent == null ? "Profit not set" : `Profit ${Number(profitPercent)}% of cost`}</span>
                : <span className={cn("bb-catalog-margin", hasCost ? getMarginClass(profit?.amount) : "text-amber-700")}>
                  {hasCost ? profitWords(profit) ?? "Profit —" : "Cost missing"}
                </span>}
            </div>
            <div className="bb-catalog-product-status">
              <span className={cn("bb-row-status",isActive?"text-emerald-700":"text-zinc-500")}><span className={cn("size-1.5 rounded-full",isActive?"bg-emerald-500":"bg-zinc-400")}/>{isActive?"Live":"Hidden"}</span>
              <span className={veg?"text-emerald-700":"text-red-700"}>{veg?"Veg":"Non-veg"}</span>
              {item.recommended&&<span title="Recommended" className="text-amber-700"><StarIcon weight="fill" size={12}/> Recommended</span>}
              {(!item.imageUrl||imgError)&&<span className="text-amber-700"><ImageIcon size={12}/> No image</span>}
            </div>
          </div>
        </div>

        {/* ══ QUICK ACTIONS ═════════════════════════════════════════════ */}
        <div className="bb-catalog-product-footer">

          {/* Row 2 — cost  |  edit  |  more */}
          <div className="bb-catalog-product-actions">
            {/* Cost / Profit button */}
            <button
              type="button"
              onClick={openCostEditor}
              disabled={isSavingCost}
              title={priceHidden ? "Ask to change the cost or profit" : hasCost ? "Edit cost price" : "Set cost to see the profit"}
              className={cn(
                "bb-catalog-cost-action",
                hasCost
                  ? "bb-catalog-secondary"
                  : "bb-catalog-secondary bb-cost-needed",
                isSavingCost && "opacity-50 pointer-events-none",
              )}
            >
              <CurrencyInrIcon className="size-3 shrink-0" />
              {hasCost
                ? <span>Cost ₹{Number(item.estimatedCost).toFixed(2)}</span>
                : <span>Set cost</span>
              }
            </button>



            {/* Edit */}
            <button
              type="button"
              onClick={() => onEdit(item)}
              title="Edit item details"
              className="bb-catalog-secondary"
            >
              <PencilSimpleLineIcon className="size-3 shrink-0" />
              <span>Edit</span>
            </button>

            {/* ⋮ Kebab menu */}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    title="More actions"
                    aria-label="More item actions" className="bb-catalog-secondary bb-catalog-overflow"
                  >
                    <DotsThreeVerticalIcon className="size-4" weight="bold" />
                  </button>
                }
              />
              <DropdownMenuContent side="bottom" align="end" className="w-52">
                <DropdownMenuItem disabled={isUpdating} onClick={() => onQuickUpdate({ available: !isActive }, item)}>
                  {isActive ? <EyeSlashIcon className="size-4" /> : <EyeIcon className="size-4" />}
                  {isActive ? "Hide from menu" : "Make available"}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={isUpdating} onClick={() => onQuickUpdate({ recommended: !item.recommended }, item)}>
                  <StarIcon className="size-4" />{item.recommended ? "Remove recommendation" : "Recommend item"}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={isUpdating} onClick={() => onQuickUpdate({ isVeg: !veg }, item)}>
                  <LeafIcon className="size-4" />{veg ? "Mark non-veg" : "Mark vegetarian"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={isUpdating}
                  onClick={() => onQuickUpdate({ available: false }, item)}
                  className="gap-2 text-xs"
                >
                  <ArchiveIcon className="size-3.5" />
                  Archive (Hide)
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => setDeleteDialogOpen(true)}
                  className="gap-2 text-xs"
                >
                  <TrashIcon className="size-3.5" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* ── Inline cost editor ──────────────────────────────── */}
          {costOpen && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 flex flex-col gap-2">
              <p className="text-[11px] font-semibold text-amber-800 leading-snug">
                Cost Price for <span className="italic">{item.name}</span>
              </p>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-medium select-none">₹</span>
                  <input
                    ref={costInputRef}
                    type="number"
                    min="0"
                    step="0.5"
                    placeholder="e.g. 25"
                    value={costInput}
                    onChange={(e) => setCostInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveCost();
                      if (e.key === "Escape") setCostOpen(false);
                    }}
                    className="w-full rounded-md border border-amber-300 bg-white pl-6 pr-2 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
                {/* Live profit preview */}
                {previewProfit != null && (
                  <span className={cn(
                    "shrink-0 text-[11px] font-semibold px-2 py-1 rounded-md border",
                    getMarginClass(previewProfit.amount),
                  )}>
                    {profitWords(previewProfit)}
                  </span>
                )}
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={isSavingCost}
                  onClick={handleSaveCost}
                  className="flex-1 flex items-center justify-center gap-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white py-1.5 text-[11px] font-semibold transition-colors active:scale-95 disabled:opacity-50"
                >
                  <CheckIcon className="size-3" />
                  {isSavingCost ? "Saving…" : "Save Cost"}
                </button>
                <button
                  type="button"
                  onClick={() => setCostOpen(false)}
                  className="flex-1 flex items-center justify-center gap-1 rounded-md border border-border bg-background text-muted-foreground py-1.5 text-[11px] font-semibold hover:bg-accent transition-colors active:scale-95"
                >
                  <XIcon className="size-3" />
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </article>

      {/* Delete confirmation — outside article so it's not blocked by card events */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move to Trash?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{item.name}</strong> will be moved to Trash.
              <br />
              You can restore it anytime from <strong>Menu → Trash</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-sm! font-medium! rounded-md!">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="text-sm! font-medium! rounded-md!"
              onClick={() => { onDelete(item); setDeleteDialogOpen(false); }}
            >
              Move to Trash
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

AdminMenuItem.propTypes = {
  item:          PropTypes.object.isRequired,
  terms:         PropTypes.object,
  gstRate:       PropTypes.number,
  promised:      PropTypes.number,
  priceHidden:   PropTypes.bool,
  operatorCredit: PropTypes.number,
  profitPercent: PropTypes.number,
  onAskChange:   PropTypes.func,
  onEdit:        PropTypes.func.isRequired,
  onDelete:      PropTypes.func.isRequired,
  onQuickUpdate: PropTypes.func.isRequired,
  onSetCost:     PropTypes.func.isRequired,
  isUpdating:    PropTypes.bool,
  isSavingCost:  PropTypes.bool,
  onImageError: PropTypes.func,
};
