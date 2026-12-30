import { useRef, useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon, CheckCircleIcon, CircleNotchIcon, DownloadSimpleIcon, HandCoinsIcon, MicrosoftExcelLogoIcon, UploadSimpleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { Art } from "@/components/menu-reviews/Art";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { useItemPricing } from "@/hooks/useItemPricing";
import { money, operatorPaid, reviewError } from "@/lib/menuReviews";
import { bulkMenuCommit, bulkMenuDownloadTemplate, bulkMenuValidate } from "@/services/menu-service";
import { MENU_REVIEW_KEYS, sendItemsForApproval } from "@/services/menu-review-service";
import "@/styles/menu-upload.css";

const MODES = { UPSERT: "Add new and update old", INSERT_ONLY: "Only add new", UPDATE_ONLY: "Only update old" };
const things = count => `${count} ${count === 1 ? "item" : "items"}`;

async function saveTemplate() {
  const response = await bulkMenuDownloadTemplate(), blob = response.data, type = response.headers?.["content-type"] || blob?.type || "";
  if (!(blob instanceof Blob) || !blob.size || type.includes("application/json")) throw new Error("no template");
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url;
  link.download = (response.headers?.["content-disposition"] || "").match(/filename="?([^";]+)"?/i)?.[1] || "menu-upload-template.xlsx";
  document.body.appendChild(link); link.click(); link.remove();
  URL.revokeObjectURL(url);
}

/** A whole menu from one Excel sheet: get the sheet, choose the filled one, check it, send it. */
export default function BulkMenuUploadModal({ onClose, onSuccess }) {
  const { activeLocationId } = useActiveLocation(), own = !useItemPricing(activeLocationId).operatorView, queryClient = useQueryClient(), navigate = useNavigate(), input = useRef(null);
  const [file, setFile] = useState(null), [over, setOver] = useState(false), [wrong, setWrong] = useState(""), [mode, setMode] = useState("UPSERT"), [onlyWrong, setOnlyWrong] = useState(false);
  const template = useMutation({ mutationFn: saveTemplate });
  const check = useMutation({ mutationFn: chosen => bulkMenuValidate(chosen, activeLocationId), onSuccess: result => setOnlyWrong(result.invalidRows > 0) }), preview = check.data;
  // An operator's menu waits for Bro & Bro. A super admin goes straight on to check it, or skips that.
  const send = useMutation({ mutationFn: () => sendItemsForApproval({ locationId: activeLocationId, fileName: file?.name, rows: preview.rows }), onSuccess: result => {
    MENU_REVIEW_KEYS.forEach(key => queryClient.invalidateQueries({ queryKey: [key] }));
    if (!preview.reviewOnly) navigate({ to: "/admin/menu-reviews", search: { review: result.id } });
  } });
  const put = useMutation({ mutationFn: () => bulkMenuCommit(preview.rows, mode, activeLocationId), onSuccess: () => onSuccess?.() });
  const busy = send.isPending || put.isPending, bad = preview?.invalidRows || 0, ready = preview && !bad && preview.validRows > 0;
  const again = () => { setFile(null); setWrong(""); check.reset(); send.reset(); put.reset(); };
  const pick = chosen => {
    if (input.current) input.current.value = ""; // So that the same file, once corrected, can be chosen again.
    if (!chosen) return;
    if (!/\.xlsx?$/i.test(chosen.name)) { setWrong("Choose an Excel file. Its name ends in .xlsx or .xls."); return; }
    setWrong(""); setFile(chosen); send.reset(); put.reset(); check.mutate(chosen);
  };

  if (send.isSuccess && preview.reviewOnly) return <Done title="Sent to Bro & Bro" onAgain={again}
    text={<>{things(send.data.items)} {send.data.items === 1 ? "is" : "are"} waiting for approval.{send.data.alreadyApproved > 0 && ` ${send.data.alreadyApproved} already approved with the same numbers, so ${send.data.alreadyApproved === 1 ? "it wasn't" : "they weren't"} sent again.`}</>}><Link to="/admin/menu-reviews" className="mu-go">See your items</Link></Done>;
  if (put.isSuccess) return <Done title="Your menu is updated" text={`${put.data.insertedCount} added, ${put.data.updatedCount} updated, ${put.data.skippedCount} skipped.`} onAgain={again}><button type="button" className="mu-go" onClick={onClose}>See the menu</button></Done>;

  return <div className="mu">
    <input ref={input} type="file" accept=".xlsx,.xls" hidden onChange={event => pick(event.target.files[0])} />
    {!preview ? <>
      <header className="mu-top"><button type="button" onClick={onClose} aria-label="Back to the menu"><ArrowLeftIcon weight="bold" /></button><h2>Upload your whole menu</h2><p>Bro &amp; Bro sets the selling price from your cost and profit.</p><Art /></header>
      <ol className="mu-steps">
        <li><i>1</i><div><b>Fill in our Excel sheet</b><p>{own ? "One row for each item: name, category, cost to make and the profit you expect." : "Type each item’s cost and the profit you expect. The sheet shows what you’ll receive, after all deductions."}</p>{!own && <p className="mu-real"><b>Keep both realistic.</b> Use what one item really costs you, and a fair profit. Menu prices must stay reasonable, so we return items that look too high.</p>}
          <button type="button" className="mu-get" disabled={template.isPending} onClick={() => template.mutate()}><DownloadSimpleIcon weight="bold" />{template.isPending ? "Getting it…" : "Get the sheet"}</button>
          {template.isError && <p role="alert" className="mu-wrong">The sheet couldn&apos;t be downloaded. Try again.</p>}</div></li>
        <li><i>2</i><div><b>Choose the filled sheet</b><p>We check every row before anything is sent.</p>
          <button type="button" className="mu-drop" data-over={over || undefined} disabled={check.isPending} onClick={() => input.current?.click()}
            onDragOver={event => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={event => { event.preventDefault(); setOver(false); pick(event.dataTransfer.files[0]); }}>
            {check.isPending ? <><CircleNotchIcon className="animate-spin" /><span><b>Checking {file?.name}</b></span></> : <><UploadSimpleIcon weight="bold" /><span><b>Choose Excel file</b><small>.xlsx or .xls, up to 10 MB</small></span></>}</button>
          {(wrong || check.isError) && <p role="alert" className="mu-wrong">{wrong || reviewError(check.error, "This file couldn't be checked. Try again.")}</p>}</div></li>
      </ol>
    </> : <>
      <header className="mu-result" data-bad={bad > 0 || undefined}>{bad ? <WarningCircleIcon weight="fill" /> : <CheckCircleIcon weight="fill" />}
        <div><h2>{bad ? `Fix ${bad} ${bad === 1 ? "row" : "rows"} first` : preview.validRows ? `${things(preview.validRows)} ready` : "This sheet is empty"}</h2>
          <p>{bad ? `Correct ${bad === 1 ? "it" : "them"} in your Excel sheet, then choose the sheet again.` : !preview.validRows ? "Add your items to it, then choose it again." : preview.reviewOnly ? "Each one goes on the menu once Bro & Bro approves it." : "Check the prices one by one, or put them straight on the menu."}</p>
          <small><MicrosoftExcelLogoIcon weight="fill" />{file?.name}</small></div></header>
      {preview.reviewOnly && !own && preview.validRows > 0 && <p className="mu-pay"><HandCoinsIcon weight="fill" aria-hidden="true" /><span><b>You receive</b> is your cost plus your profit, after all deductions. It’s credited to you for each one sold, once Bro &amp; Bro approves the item.</span></p>}
      {ready && !preview.reviewOnly && <fieldset className="mu-modes"><legend>When you put them straight on the menu</legend>{Object.entries(MODES).map(([key, label]) => <label key={key}><input type="radio" name="uploadMode" checked={mode === key} onChange={() => setMode(key)} />{label}</label>)}</fieldset>}
      {bad > 0 && preview.validRows > 0 && <div className="mu-tabs" role="group" aria-label="Show"><button type="button" aria-pressed={onlyWrong} onClick={() => setOnlyWrong(true)}>To fix <b>{bad}</b></button><button type="button" aria-pressed={!onlyWrong} onClick={() => setOnlyWrong(false)}>All rows <b>{preview.totalRows}</b></button></div>}
      <ul className="mu-rows">{preview.rows.filter(row => !onlyWrong || row.status === "ROW_ERROR").map(row => <Row key={row.rowNumber} row={row} operator={preview.reviewOnly} own={own} />)}</ul>
      <footer className="mu-foot">
        {(send.isError || put.isError) && <p role="alert" className="mu-wrong">{reviewError(send.error || put.error, "It wasn't saved. Try again.")}</p>}
        <button type="button" className={ready ? "mu-other" : "mu-go"} disabled={busy} onClick={() => input.current?.click()}>{ready ? "Change file" : "Choose the corrected sheet"}</button>
        {ready && !preview.reviewOnly && <button type="button" className="mu-other" disabled={busy} onClick={() => put.mutate()}>{put.isPending ? "Saving…" : "Put on menu"}</button>}
        {ready && <button type="button" className="mu-go" disabled={busy} onClick={() => send.mutate()}>{send.isPending ? "Sending…" : preview.reviewOnly ? "Send to Bro & Bro" : "Check prices"}</button>}
      </footer>
    </>}
  </div>;
}
BulkMenuUploadModal.propTypes = { onClose: PropTypes.func.isRequired, onSuccess: PropTypes.func };

function Row({ row, operator, own }) {
  const known = row.cost != null && row.profitPercent != null, paid = known ? operatorPaid(row.cost, row.profitPercent) : null, sum = operator ? paid : row.price;
  return <li data-bad={row.status === "ROW_ERROR" || undefined}>
    <span><b>{row.name || `Item ${row.rowNumber} in the sheet has no name`}</b><small>{row.categoryName}</small><small>{paid != null ? `${money(row.cost)} cost + ${money(paid - row.cost)} profit (${Number(row.profitPercent)}% of cost)` : [row.cost != null && `${money(row.cost)} cost`, row.profitPercent != null && `profit ${Number(row.profitPercent)}% of cost`].filter(Boolean).join(", ")}</small></span>
    {sum != null && <span className="mu-sum"><b>{money(sum)}</b><small>{!operator ? "selling price" : own ? "cost + profit" : "you receive"}</small></span>}
    {row.errors?.length > 0 && <ul>{row.errors.map((error, index) => <li key={index}>{error.column}: {error.message}</li>)}</ul>}
  </li>;
}
Row.propTypes = { row: PropTypes.object.isRequired, operator: PropTypes.bool, own: PropTypes.bool };

const Done = ({ title, text, onAgain, children }) => <div className="mu"><section className="mu-done"><CheckCircleIcon weight="fill" /><h2>{title}</h2><p>{text}</p>{children}<button type="button" className="mu-other" onClick={onAgain}>Upload another sheet</button></section></div>;
Done.propTypes = { title: PropTypes.string.isRequired, text: PropTypes.node.isRequired, onAgain: PropTypes.func.isRequired, children: PropTypes.node };
