import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { DIALOG_SURFACE, PAGE_SURFACE } from "@/components/admin/toolSurface";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  bulkMenuValidate,
  bulkMenuCommit,
  bulkMenuDownloadTemplate,
} from "../../services/menu-service";
import { CheckCircleIcon, CircleNotchIcon, DownloadIcon, MicrosoftExcelLogoIcon, UploadIcon, XCircleIcon } from "@phosphor-icons/react";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { dayText, money, operatorGets, REVIEW_STATUS, reviewError } from "@/lib/menuReviews";
import { getSentMenus, sendMenuForReview } from "@/services/menu-review-service";

const STEP = {
  IDLE: "IDLE",
  VALIDATING: "VALIDATING",
  PREVIEW: "PREVIEW",
  COMMITTING: "COMMITTING",
  DONE: "DONE",
  SENT: "SENT",
};

const SENT_COLORS = {
  WAITING: "bg-amber-100 text-amber-900",
  SENT: "bg-blue-100 text-blue-900",
  LIVE: "bg-green-100 text-green-900",
  CLOSED: "bg-slate-100 text-slate-700",
};

export default function BulkMenuUploadModal({ open, onClose, onSuccess, asPage = false }) {
  const S = asPage ? PAGE_SURFACE : DIALOG_SURFACE;
  const fileInputRef = useRef(null);
  const [step, setStep] = useState(STEP.IDLE);
  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [preview, setPreview] = useState(null); // BulkMenuPreviewResponse
  const [summary, setSummary] = useState(null); // BulkMenuUploadSummary
  const [uploadMode, setUploadMode] = useState("UPSERT");
  const [error, setError] = useState(null);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);
  const { activeLocationId } = useActiveLocation();
  const queryClient = useQueryClient(), navigate = useNavigate();
  const sentMenus = useQuery({ queryKey: ["sent-menus", activeLocationId], queryFn: () => getSentMenus(activeLocationId), enabled: open && Boolean(activeLocationId) });

  // ---- helpers ----
  const reset = () => {
    setStep(STEP.IDLE);
    setSelectedFile(null);
    setPreview(null);
    setSummary(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const pickFile = (file) => {
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!name.endsWith(".xlsx") && !name.endsWith(".xls")) {
      setError("Please upload an Excel file (.xlsx or .xls).");
      return;
    }
    setError(null);
    setSelectedFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    pickFile(e.dataTransfer.files[0]);
  };

  const handleValidate = async () => {
    if (!selectedFile) return;
    setStep(STEP.VALIDATING);
    setError(null);
    try {
      const preview = await bulkMenuValidate(selectedFile, activeLocationId);
      setPreview(preview);
      setStep(STEP.PREVIEW);
    } catch (err) {
      setError(
        reviewError(err, err?.message || "Validation failed."),
      );
      setStep(STEP.IDLE);
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    const validRows = preview.rows.filter((r) => r.status === "ROW_OK");
    if (validRows.length === 0) return;
    setStep(STEP.COMMITTING);
    setError(null);
    try {
      const summary = await bulkMenuCommit(validRows, uploadMode, activeLocationId);
      setSummary(summary);
      setStep(STEP.DONE);
      onSuccess?.();
    } catch (err) {
      setError(
        err?.response?.data?.message || err?.message || "Commit failed.",
      );
      setStep(STEP.PREVIEW);
    }
  };

  // An operator's menu waits for Bro & Bro. A super admin goes straight on to check it.
  const handleSendForReview = async () => {
    setStep(STEP.COMMITTING);
    setError(null);
    try {
      const { id } = await sendMenuForReview(activeLocationId, selectedFile?.name, preview.rows);
      queryClient.invalidateQueries({ queryKey: ["sent-menus", activeLocationId] });
      queryClient.invalidateQueries({ queryKey: ["menu-reviews"] });
      if (preview.reviewOnly) setStep(STEP.SENT);
      else navigate({ to: "/admin/menu-reviews", search: { review: id } });
    } catch (err) {
      setError(reviewError(err, "The menu wasn't sent. Try again."));
      setStep(STEP.PREVIEW);
    }
  };

  const handleDownloadTemplate = async () => {
    if (isDownloadingTemplate) return;
    setIsDownloadingTemplate(true);
    setError(null);
    try {
      const response = await bulkMenuDownloadTemplate();
      const blob = response.data;
      const contentType = response.headers?.["content-type"] || blob?.type || "";
      console.debug("[BulkMenuUpload] Template response", {
        status: response.status,
        contentType,
        size: blob?.size || 0,
      });
      if (response.status !== 200 || !(blob instanceof Blob) || blob.size === 0) {
        throw new Error("Template response was empty or invalid.");
      }
      if (contentType.includes("application/json")) {
        const message = await blob.text();
        throw new Error(message || "Template endpoint returned an error.");
      }
      const disposition = response.headers?.["content-disposition"] || "";
      const filenameMatch = disposition.match(/filename="?([^";]+)"?/i);
      const filename = filenameMatch?.[1] || "menu-upload-template.xlsx";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("[BulkMenuUpload] Template download failed", {
        status: err?.response?.status,
        contentType: err?.response?.headers?.["content-type"],
        message: err?.message,
      });
      setError("Unable to download the template. Please try again.");
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const hasErrors = preview && preview.invalidRows > 0;
  const canCommit =
    preview && preview.invalidRows === 0 && preview.validRows > 0;

  return (
    <S.Root open={open} onOpenChange={(v) => !v && handleClose()}>
      <S.Content className="max-w-3xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden">
        <S.Header className="px-6 pt-6 pb-4 border-b shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div>
              <S.Title className="text-lg font-semibold flex items-center gap-2">
                <MicrosoftExcelLogoIcon weight="fill" className="size-5 text-primary" />
                Bulk Menu Upload
              </S.Title>
              <S.Description className="mt-1 text-sm text-muted-foreground">
                Fill in what each item costs to make and the profit you expect.
                Bro &amp; Bro sets the selling price from them.
              </S.Description>
            </div>
          </div>
        </S.Header>

        {/* Body – scrollable */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* ---- IDLE / file picker ---- */}
          {(step === STEP.IDLE || step === STEP.VALIDATING) && (
            <>
              {/* Download template hint */}
              <div className="flex items-center gap-3 rounded-xl border border-dashed border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
                <DownloadIcon className="size-4 shrink-0" />
                <span>
                  Don't have the template?{" "}
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    disabled={isDownloadingTemplate}
                    className="font-semibold underline underline-offset-2 hover:text-blue-900"
                  >
                    {isDownloadingTemplate
                      ? "Downloading template..."
                      : "Download the Excel template"}
                  </button>{" "}
                  and fill it in before uploading.
                </span>
              </div>

              {sentMenus.data?.length > 0 && (
                <ul className="divide-y divide-slate-100 rounded-xl border text-sm" aria-label="Menus sent for a price check">
                  {sentMenus.data.map((menu) => (
                    <li key={menu.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3">
                      <span className="min-w-0 break-words font-medium">{menu.fileName}<span className="block text-xs font-normal text-muted-foreground">{menu.items} items, sent {dayText(menu.createdAt)}</span></span>
                      <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${SENT_COLORS[menu.status]}`}>{REVIEW_STATUS[menu.status].forSender}</span>
                    </li>
                  ))}
                </ul>
              )}

              {/* Drop zone */}
              <div
                className={`relative flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed transition-colors cursor-pointer py-12 ${
                  dragOver
                    ? "border-primary bg-primary/5"
                    : selectedFile
                      ? "border-green-400 bg-green-50"
                      : "border-slate-200 bg-slate-50 hover:border-primary/50"
                }`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={(e) => pickFile(e.target.files[0])}
                />
                {selectedFile ? (
                  <>
                    <CheckCircleIcon className="size-10 text-green-500" />
                    <div className="text-center">
                      <p className="font-semibold text-green-700">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {(selectedFile.size / 1024).toFixed(1)} KB — click to
                        change
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <UploadIcon className="size-10 text-slate-400" />
                    <div className="text-center">
                      <p className="font-semibold text-slate-700">
                        Drop your Excel file here
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        or click to browse (.xlsx / .xls, max 10 MB)
                      </p>
                    </div>
                  </>
                )}
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  <XCircleIcon className="size-4 shrink-0" />
                  {error}
                </div>
              )}
            </>
          )}

          {/* ---- PREVIEW ---- */}
          {(step === STEP.PREVIEW || step === STEP.COMMITTING) && preview && (
            <>
              {/* Summary cards */}
              <div className="grid grid-cols-3 gap-3">
                <StatCard
                  label="Total Rows"
                  value={preview.totalRows}
                  color="slate"
                />
                <StatCard
                  label="Valid"
                  value={preview.validRows}
                  color="green"
                />
                <StatCard
                  label="Errors"
                  value={preview.invalidRows}
                  color={preview.invalidRows > 0 ? "red" : "green"}
                />
              </div>

              {/* Error banner */}
              {hasErrors && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  <XCircleIcon className="size-4 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold">
                      Fix these rows first
                    </p>
                    <p className="text-xs mt-0.5">
                      Correct the highlighted rows in your Excel file and
                      re-upload.
                    </p>
                  </div>
                </div>
              )}

              {canCommit && (
                <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                  <CheckCircleIcon className="size-4 shrink-0" />
                  <span>
                    <span className="font-semibold">{preview.validRows} items</span>{" "}
                    {preview.reviewOnly
                      ? "are ready to send. Bro & Bro checks them, sets the selling price and puts them on the menu."
                      : "are ready. Check the prices one by one, or put them straight on the menu."}
                  </span>
                </div>
              )}

              {/* Upload mode selector */}
              {canCommit && !preview.reviewOnly && (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="text-muted-foreground font-medium">
                    Upload mode:
                  </span>
                  {["UPSERT", "INSERT_ONLY", "UPDATE_ONLY"].map((mode) => (
                    <label
                      key={mode}
                      className="flex items-center gap-1.5 cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="uploadMode"
                        value={mode}
                        checked={uploadMode === mode}
                        onChange={() => setUploadMode(mode)}
                        className="accent-primary"
                      />
                      <span
                        className={
                          uploadMode === mode
                            ? "font-semibold text-primary"
                            : "text-slate-600"
                        }
                      >
                        {mode === "UPSERT"
                          ? "Upsert"
                          : mode === "INSERT_ONLY"
                            ? "Insert only"
                            : "Update only"}
                      </span>
                    </label>
                  ))}
                </div>
              )}

              {/* Row table */}
              <div className="rounded-xl border overflow-hidden text-sm">
                <div className="overflow-x-auto max-h-64">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 sticky top-0 z-10">
                      <tr>
                        <th className="px-3 py-2 text-xs font-semibold text-muted-foreground w-12 hidden sm:table-cell">
                          #
                        </th>
                        <th className="px-3 py-2 text-xs font-semibold text-muted-foreground">
                          Name
                        </th>
                        <th className="px-3 py-2 text-xs font-semibold text-muted-foreground hidden sm:table-cell">
                          Category
                        </th>
                        <th className="px-3 py-2 text-xs font-semibold text-muted-foreground">
                          Cost
                        </th>
                        <th className="px-3 py-2 text-xs font-semibold text-muted-foreground">
                          Profit
                        </th>
                        <th className="px-3 py-2 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                          {preview.reviewOnly ? "Cost + profit" : "Selling price"}
                        </th>
                        <th className="px-3 py-2 text-xs font-semibold text-muted-foreground">
                          Status
                        </th>
                        <th className="px-3 py-2 text-xs font-semibold text-muted-foreground">
                          Errors
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {preview.rows.map((row) => (
                        <tr
                          key={row.rowNumber}
                          className={
                            row.status === "ROW_ERROR"
                              ? "bg-red-50"
                              : "bg-white"
                          }
                        >
                          <td className="px-3 py-2 text-muted-foreground hidden sm:table-cell">
                            {row.rowNumber}
                          </td>
                          <td className="px-3 py-2 font-medium">
                            {row.name || (
                              <span className="text-muted-foreground italic">
                                —
                              </span>
                            )}
                            <span className="block text-xs font-normal text-muted-foreground sm:hidden">{row.categoryName}</span>
                          </td>
                          <td className="px-3 py-2 text-muted-foreground hidden sm:table-cell">
                            {row.categoryName || "—"}
                          </td>
                          <td className="px-3 py-2">
                            {row.cost != null ? money(row.cost) : "—"}
                          </td>
                          <td className="px-3 py-2">
                            {row.profitPercent != null ? `${Number(row.profitPercent)}%` : "—"}
                          </td>
                          <td className="px-3 py-2 font-semibold">
                            {preview.reviewOnly
                              ? row.cost != null && row.profitPercent != null ? money(operatorGets(row.cost, row.profitPercent)) : "—"
                              : row.price != null ? money(row.price) : "—"}
                          </td>
                          <td className="px-3 py-2">
                            {row.status === "ROW_OK" ? (
                              <Badge className="bg-green-100 text-green-700 border-green-200 hover:bg-green-100 text-xs">
                                OK
                              </Badge>
                            ) : (
                              <Badge className="bg-red-100 text-red-700 border-red-200 hover:bg-red-100 text-xs">
                                Error
                              </Badge>
                            )}
                          </td>
                          <td className="px-3 py-2 text-xs text-red-600">
                            {row.errors && row.errors.length > 0 ? (
                              <ul className="space-y-0.5">
                                {row.errors.map((e, i) => (
                                  <li key={i}>
                                    <span className="font-semibold">
                                      {e.column}:
                                    </span>{" "}
                                    {e.message}
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  <XCircleIcon className="size-4 shrink-0" />
                  {error}
                </div>
              )}
            </>
          )}

          {step === STEP.SENT && (
            <div className="flex flex-col items-center gap-4 py-8 text-center">
              <CheckCircleIcon className="size-14 text-green-500" />
              <div>
                <h3 className="text-lg font-semibold">Sent to Bro &amp; Bro</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  We&apos;ll check your {preview?.validRows} items and email you if anything should change.
                </p>
              </div>
            </div>
          )}

          {/* ---- DONE ---- */}
          {step === STEP.DONE && summary && (
            <div className="flex flex-col items-center gap-4 py-8 text-center">
              <CheckCircleIcon className="size-14 text-green-500" />
              <div>
                <h3 className="text-lg font-semibold">Upload Complete!</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Your menu has been updated successfully.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-4 w-full max-w-sm mt-2">
                <StatCard
                  label="Inserted"
                  value={summary.insertedCount}
                  color="green"
                />
                <StatCard
                  label="Updated"
                  value={summary.updatedCount}
                  color="blue"
                />
                <StatCard
                  label="Skipped"
                  value={summary.skippedCount}
                  color="slate"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t bg-slate-50/60 shrink-0 flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="outline"
            onClick={step === STEP.DONE || step === STEP.SENT ? handleClose : reset}
            disabled={step === STEP.VALIDATING || step === STEP.COMMITTING}
          >
            {step === STEP.DONE || step === STEP.SENT ? "Close" : step === STEP.PREVIEW || step === STEP.COMMITTING ? "Re-upload" : "Reset"}
          </Button>

          <div className="flex flex-wrap gap-2">
            {step === STEP.DONE || step === STEP.SENT ? null : step === STEP.PREVIEW ||
              step === STEP.COMMITTING ? (
              <>
                {!preview?.reviewOnly && (
                  <Button variant="outline" onClick={handleCommit} disabled={!canCommit || step === STEP.COMMITTING}>
                    Put on menu
                  </Button>
                )}
                <Button
                  onClick={handleSendForReview}
                  disabled={!canCommit || step === STEP.COMMITTING}
                  className="gap-2"
                >
                  {step === STEP.COMMITTING && (
                    <CircleNotchIcon className="size-4 animate-spin" />
                  )}
                  {step === STEP.COMMITTING ? "Saving…" : preview?.reviewOnly ? "Send to Bro & Bro" : "Check prices"}
                </Button>
              </>
            ) : (
              <Button
                onClick={handleValidate}
                disabled={!selectedFile || step === STEP.VALIDATING}
                className="gap-2"
              >
                {step === STEP.VALIDATING && (
                  <CircleNotchIcon className="size-4 animate-spin" />
                )}
                {step === STEP.VALIDATING ? "Validating…" : "Validate File"}
              </Button>
            )}
          </div>
        </div>
      </S.Content>
    </S.Root>
  );
}

function StatCard({ label, value, color }) {
  const colors = {
    slate: "bg-slate-50 border-slate-200 text-slate-700",
    green: "bg-green-50 border-green-200 text-green-700",
    red: "bg-red-50 border-red-200 text-red-700",
    blue: "bg-blue-50 border-blue-200 text-blue-700",
  };
  return (
    <div
      className={`rounded-xl border px-4 py-3 text-center ${colors[color] || colors.slate}`}
    >
      <div className="text-2xl font-bold">{value}</div>
      <div className="text-xs mt-0.5 font-medium">{label}</div>
    </div>
  );
}
